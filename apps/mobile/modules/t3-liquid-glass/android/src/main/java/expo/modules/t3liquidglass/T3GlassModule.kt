package expo.modules.t3liquidglass

import android.content.Context
import android.graphics.BlendMode
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.ceil
import kotlin.math.min

class T3GlassModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3Glass")
    View(T3GlassView::class) {
      Prop("targetTag") { view: T3GlassView, tag: Int? -> view.setTargetTag(tag) }
      // Negative means a capsule: half the shorter side.
      Prop("cornerRadius") { view: T3GlassView, value: Float -> view.style { cornerRadius = value } }
      Prop("blurRadius") { view: T3GlassView, value: Float -> view.style { blurRadius = value } }
      Prop("lensHeight") { view: T3GlassView, value: Float -> view.style { lensHeight = value } }
      Prop("lensAmount") { view: T3GlassView, value: Float -> view.style { lensAmount = value } }
      Prop("dispersion") { view: T3GlassView, value: Boolean -> view.style { dispersion = value } }
      Prop("saturation") { view: T3GlassView, value: Float -> view.style { saturation = value } }
      Prop("surfaceColor") { view: T3GlassView, value: Int? -> view.style { surfaceColor = value ?: 0 } }
      Prop("fallbackColor") { view: T3GlassView, value: Int? -> view.style { fallbackColor = value ?: 0 } }
      Prop("highlight") { view: T3GlassView, value: Float -> view.style { highlight = value } }
      Prop("shadowOpacity") { view: T3GlassView, value: Float -> view.style { shadowOpacity = value } }
    }
  }
}

/**
 * Liquid glass over a [T3GlassTargetView]: the target's recorded content, offset to sit behind
 * this view, saturated, blurred and bent at the rim (API 33+), under a surface tint and rim light.
 * Without a target or below API 31 it paints [GlassStyle.fallbackColor] instead.
 */
class T3GlassView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal class GlassStyle {
    var cornerRadius = -1f
    var blurRadius = 6f
    var lensHeight = 16f
    var lensAmount = 26f
    var dispersion = true
    var saturation = 1.5f
    var surfaceColor = 0
    var fallbackColor = 0
    var highlight = 0.5f
    var shadowOpacity = 0f
  }

  private val density = resources.displayMetrics.density
  private val glass = GlassStyle()
  private var targetTag: Int? = null
  private var target: GlassTargetLayout? = null
  private val node: RenderNode? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) RenderNode("T3Glass") else null
  private var recorded = false
  private var recordedX = 0
  private var recordedY = 0
  private var recordedWidth = -1
  private var recordedHeight = -1
  private var effectStale = true
  private val location = IntArray(2)
  private val targetLocation = IntArray(2)
  private val rect = RectF()
  private val outline = Path()
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val clearPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
  }
  private val rimShader: RuntimeShader? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) RuntimeShader(GlassShaders.HIGHLIGHT) else null
  private val refraction: RuntimeShader? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) RuntimeShader(GlassShaders.REFRACTION) else null

  // Re-recording the backdrop node does not invalidate this view: its display list references the
  // node, so the frame being drawn picks up the new offset without scheduling another one.
  private val preDraw = ViewTreeObserver.OnPreDrawListener {
    syncBackdrop()
    true
  }

  init {
    setWillNotDraw(false)
    clipChildren = false
  }

  internal fun style(block: GlassStyle.() -> Unit) {
    glass.block()
    effectStale = true
    invalidate()
  }

  internal fun setTargetTag(tag: Int?) {
    if (tag == targetTag) return
    targetTag = tag
    target = null
    recorded = false
    if (isAttachedToWindow) resolveTarget()
    invalidate()
  }

  private fun resolveTarget(): GlassTargetLayout? {
    target?.takeIf { it.isAttachedToWindow }?.let { return it }
    val tag = targetTag ?: return null
    val host = runCatching { appContext.findView<T3GlassTargetView>(tag) }.getOrNull() ?: return null
    // A glass view inside its own target would record a node that contains itself.
    var parent = this.parent
    while (parent != null) {
      if (parent === host) return null
      parent = parent.parent
    }
    target = host.layout
    recorded = false
    return host.layout
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(preDraw)
    // Leaving the window drops the node's offscreen layer, and the blur set on it did not come back
    // when a screen returned (the glass showed its tint over sharp content), so set it again.
    effectStale = true
    resolveTarget()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(preDraw)
    node?.discardDisplayList()
    recorded = false
    target = null
    super.onDetachedFromWindow()
  }

  private fun radius(): Float {
    val half = min(width, height) / 2f
    return if (glass.cornerRadius < 0f) half else min(glass.cornerRadius * density, half)
  }

  private fun padding(): Int = ceil(glass.blurRadius * density * 2f).toInt()

  private fun liveBackdrop(): Boolean =
    node != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && resolveTarget()?.renderNode != null

  private fun syncBackdrop() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val node = node ?: return
    val target = resolveTarget()
    val source = target?.renderNode
    if (target == null || source == null || width == 0 || height == 0) {
      if (recorded) {
        node.discardDisplayList()
        recorded = false
        invalidate()
      }
      return
    }
    getLocationInWindow(location)
    target.getLocationInWindow(targetLocation)
    val x = location[0] - targetLocation[0]
    val y = location[1] - targetLocation[1]
    if (!recorded) invalidate()
    if (recorded && !effectStale && x == recordedX && y == recordedY &&
      width == recordedWidth && height == recordedHeight
    ) {
      return
    }
    val pad = padding()
    node.setPosition(0, 0, width + 2 * pad, height + 2 * pad)
    val canvas = node.beginRecording()
    try {
      // Where the glass reaches past the target (a bar over the status bar, the target's edge) the
      // blur would fade to transparent and let sharp content through; an opaque fallback is what
      // the page would show there.
      if (Color.alpha(glass.fallbackColor) == 255) canvas.drawColor(glass.fallbackColor)
      canvas.translate((pad - x).toFloat(), (pad - y).toFloat())
      canvas.drawRenderNode(source)
    } finally {
      node.endRecording()
    }
    if (effectStale || width != recordedWidth || height != recordedHeight) {
      node.setRenderEffect(buildEffect(pad.toFloat()))
      effectStale = false
    }
    recorded = true
    recordedX = x
    recordedY = y
    recordedWidth = width
    recordedHeight = height
  }

  private fun buildEffect(pad: Float): RenderEffect? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
    var effect: RenderEffect? = null
    if (glass.saturation != 1f) {
      val matrix = ColorMatrix().apply { setSaturation(glass.saturation) }
      effect = RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(matrix))
    }
    val blur = glass.blurRadius * density
    if (blur > 0f) {
      effect = if (effect == null) {
        RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP)
      } else {
        RenderEffect.createBlurEffect(blur, blur, effect, Shader.TileMode.CLAMP)
      }
    }
    val lensHeight = glass.lensHeight * density
    val lensAmount = glass.lensAmount * density
    val shader = refraction
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && shader != null &&
      lensHeight > 0f && lensAmount > 0f
    ) {
      shader.setFloatUniform("size", width.toFloat(), height.toFloat())
      shader.setFloatUniform("offset", -pad, -pad)
      shader.setFloatUniform("radius", radius())
      shader.setFloatUniform("refractionHeight", min(lensHeight, min(width, height) / 2f))
      shader.setFloatUniform("refractionAmount", -lensAmount)
      shader.setFloatUniform("chromaticAberration", if (glass.dispersion) 1f else 0f)
      val lens = RenderEffect.createRuntimeShaderEffect(shader, "content")
      effect = if (effect == null) lens else RenderEffect.createChainEffect(lens, effect)
    }
    return effect
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    effectStale = true
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (width == 0 || height == 0) return
    val radius = radius()
    rect.set(0f, 0f, width.toFloat(), height.toFloat())
    outline.rewind()
    outline.addRoundRect(rect, radius, radius, Path.Direction.CW)
    drawShadow(canvas, radius)
    val live = liveBackdrop() && canvas.isHardwareAccelerated
    if (live && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      if (!recorded) syncBackdrop()
      val pad = padding().toFloat()
      val save = canvas.save()
      canvas.clipPath(outline)
      canvas.translate(-pad, -pad)
      node?.let { canvas.drawRenderNode(it) }
      canvas.restoreToCount(save)
    }
    val fill = if (live) glass.surfaceColor else glass.fallbackColor.takeIf { it != 0 } ?: glass.surfaceColor
    if (Color.alpha(fill) > 0) {
      fillPaint.color = fill
      canvas.drawRoundRect(rect, radius, radius, fillPaint)
    }
    drawRim(canvas, radius)
  }

  private fun drawShadow(canvas: Canvas, radius: Float) {
    if (glass.shadowOpacity <= 0f) return
    val blur = 18f * density
    val dy = 3f * density
    shadowPaint.color = Color.argb((glass.shadowOpacity * 255).toInt().coerceIn(0, 255), 0, 0, 0)
    if (shadowPaint.maskFilter == null) shadowPaint.maskFilter = BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
    val save = canvas.saveLayer(-blur * 2, -blur * 2, width + blur * 2, height + blur * 2 + dy, null)
    canvas.translate(0f, dy)
    canvas.drawRoundRect(rect, radius, radius, shadowPaint)
    canvas.translate(0f, -dy)
    canvas.drawRoundRect(rect, radius, radius, clearPaint)
    canvas.restoreToCount(save)
  }

  private fun drawRim(canvas: Canvas, radius: Float) {
    if (glass.highlight <= 0f) return
    val shader = rimShader
    val width = ceil(0.5f * density) * 2f
    rimPaint.strokeWidth = width
    if (rimPaint.maskFilter == null) rimPaint.maskFilter = BlurMaskFilter(0.25f * density, BlurMaskFilter.Blur.NORMAL)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && shader != null) {
      shader.setFloatUniform("size", this.width.toFloat(), height.toFloat())
      shader.setFloatUniform("radius", radius)
      shader.setColorUniform("color", Color.WHITE)
      shader.setFloatUniform("angle", (45.0 * Math.PI / 180.0).toFloat())
      shader.setFloatUniform("falloff", 1f)
      rimPaint.shader = shader
      rimPaint.blendMode = BlendMode.PLUS
      rimPaint.color = Color.argb((glass.highlight * 255).toInt().coerceIn(0, 255), 255, 255, 255)
    } else {
      rimPaint.shader = null
      rimPaint.color = Color.argb((glass.highlight * 0.5f * 255).toInt().coerceIn(0, 255), 255, 255, 255)
    }
    val save = canvas.save()
    canvas.clipPath(outline)
    canvas.drawRoundRect(rect, radius, radius, rimPaint)
    canvas.restoreToCount(save)
  }
}
