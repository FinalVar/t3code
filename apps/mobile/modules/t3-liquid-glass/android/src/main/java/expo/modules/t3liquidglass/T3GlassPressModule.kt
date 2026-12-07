package expo.modules.t3liquidglass

import android.content.Context
import android.view.Choreographer
import android.view.MotionEvent
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sign
import kotlin.math.sqrt

class T3GlassPressModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3GlassPress")
    View(T3GlassPressView::class) {
      Prop("enabled") { view: T3GlassPressView, value: Boolean -> view.enabledPress = value }
    }
  }
}

/**
 * prism_ui's ElasticPress, as FlClash presses its glass: a finger swells the pane (glass and
 * content) by an eighth of twice its size, 16 dp at most, on a bouncy spring, pulls it toward where
 * it drags, rubber-banded within 7/32 of its shorter side and stretched along the pull, and lights
 * the [T3GlassView]s inside from where it is. It only watches the touches its children get, so
 * buttons inside, Compose ones included, keep working.
 */
class T3GlassPressView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var enabledPress = true

  private val density = resources.displayMetrics.density
  private val lift = Spring(311f, 0.593f)
  private val pullX = Spring(1300f, 1f)
  private val pullY = Spring(1300f, 1f)
  private var pointerId = -1
  private var originX = 0f
  private var originY = 0f
  private var releasing = false
  private var lastFrame = 0L
  private var animating = false

  private val frame = Choreographer.FrameCallback { now -> step(now) }

  init {
    clipChildren = false
  }

  // React Native lays out the children; LinearLayout's own pass would stack them.
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(
      MeasureSpec.getSize(widthMeasureSpec),
      MeasureSpec.getSize(heightMeasureSpec),
    )
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (enabledPress) observe(event)
    return super.dispatchTouchEvent(event)
  }

  private fun observe(event: MotionEvent) {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        pointerId = event.getPointerId(0)
        originX = event.rawX
        originY = event.rawY
        releasing = false
        lift.target = 1f
        light(event.x, event.y)
        startMotion()
      }
      MotionEvent.ACTION_MOVE -> {
        val index = event.findPointerIndex(pointerId)
        if (index < 0) return
        val limit = min(width, height) * PULL_LIMIT
        pullX.target = rubberBand(event.rawX - originX, limit)
        pullY.target = rubberBand(event.rawY - originY, limit)
        light(event.getX(index), event.getY(index))
        startMotion()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> release()
      MotionEvent.ACTION_POINTER_UP -> {
        if (event.getPointerId(event.actionIndex) == pointerId) release()
      }
    }
  }

  private fun release() {
    if (pointerId < 0) return
    pointerId = -1
    pullX.target = 0f
    pullY.target = 0f
    // A tap lets go before the swell has risen; it rises all the way first, as UIKit pops it.
    releasing = true
    settle()
    lightOff()
    startMotion()
  }

  private fun settle() {
    if (releasing && lift.value >= LIFT_SNAP) {
      releasing = false
      lift.target = 0f
    }
  }

  private fun light(x: Float, y: Float) {
    forEachGlass(this, 0f, 0f) { glass, left, top -> glass.setPressLocal(x - left, y - top) }
  }

  private fun lightOff() {
    forEachGlass(this, 0f, 0f) { glass, _, _ -> glass.setPressLocal(null, null) }
  }

  // The glass inside, with where each lies in this view, short of a press view nested inside.
  private fun forEachGlass(
    group: ViewGroup,
    left: Float,
    top: Float,
    block: (T3GlassView, Float, Float) -> Unit,
  ) {
    for (index in 0 until group.childCount) {
      val child = group.getChildAt(index)
      val childLeft = left + child.left
      val childTop = top + child.top
      when (child) {
        is T3GlassView -> block(child, childLeft, childTop)
        is T3GlassPressView -> Unit
        is ViewGroup -> forEachGlass(child, childLeft, childTop, block)
      }
    }
  }

  private fun startMotion() {
    if (animating) return
    animating = true
    lastFrame = 0L
    Choreographer.getInstance().postFrameCallback(frame)
  }

  private fun step(now: Long) {
    val dt = if (lastFrame == 0L) 1f / 60f else min((now - lastFrame) / 1e9f, 1f / 20f)
    lastFrame = now
    lift.step(dt)
    pullX.step(dt)
    pullY.step(dt)
    settle()
    apply()
    if (lift.resting() && pullX.resting() && pullY.resting() && !releasing) {
      animating = false
      return
    }
    Choreographer.getInstance().postFrameCallback(frame)
  }

  private fun apply() {
    val w = max(width, 1).toFloat()
    val h = max(height, 1).toFloat()
    val growth = min(PRESS_GROWTH, MAX_PRESS_GROWTH * density / max(w, h))
    val swell = 1f + lift.value * growth
    pivotX = w / 2f
    pivotY = h / 2f
    scaleX = swell * (1f + abs(pullX.value) / w * PULL_STRETCH)
    scaleY = swell * (1f + abs(pullY.value) / h * PULL_STRETCH)
    translationX = pullX.value
    translationY = pullY.value
  }

  override fun onDetachedFromWindow() {
    Choreographer.getInstance().removeFrameCallback(frame)
    animating = false
    pointerId = -1
    releasing = false
    lift.reset()
    pullX.reset()
    pullY.reset()
    apply()
    super.onDetachedFromWindow()
  }

  private class Spring(private val stiffness: Float, ratio: Float) {
    private val damping = 2f * ratio * sqrt(stiffness)
    var value = 0f
    var velocity = 0f
    var target = 0f

    fun step(dt: Float) {
      // Semi-implicit Euler in small steps holds a stiff spring steady.
      var left = dt
      while (left > 0f) {
        val h = min(left, 1f / 240f)
        velocity += (-stiffness * (value - target) - damping * velocity) * h
        value += velocity * h
        left -= h
      }
      if (resting()) {
        value = target
        velocity = 0f
      }
    }

    fun resting() = abs(value - target) < 1e-3f && abs(velocity) < 1e-2f

    fun reset() {
      value = 0f
      velocity = 0f
      target = 0f
    }
  }

  private companion object {
    const val PRESS_GROWTH = 1f / 4f
    const val MAX_PRESS_GROWTH = 16f
    const val PULL_LIMIT = 7f / 32f
    const val PULL_STRETCH = 0.5f
    const val LIFT_SNAP = 0.975f

    fun rubberBand(offset: Float, limit: Float): Float {
      if (limit <= 0f) return 0f
      return sign(offset) * limit * (1f - 1f / (abs(offset) * 0.55f / limit + 1f))
    }
  }
}
