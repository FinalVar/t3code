package expo.modules.t3liquidglass

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.BlendMode
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.view.View
import android.view.ViewTreeObserver
import android.view.animation.DecelerateInterpolator
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

class T3GlassModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3Glass")
    View(T3GlassView::class) {
      Prop("targetTag") { view: T3GlassView, tag: Int? -> view.setTargetTag(tag) }
      // Negative means a capsule: half the shorter side.
      Prop("cornerRadius") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.cornerRadius, value) { view.glass.cornerRadius = it }
      }
      Prop("tint") { view: T3GlassView, value: Int? ->
        val next = value ?: 0
        view.setProp(view.glass.tint, next) { view.glass.tint = it }
      }
      Prop("contrast") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.contrast, value) { view.glass.contrast = it }
      }
      Prop("blur") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.blur, value) { view.glass.blur = it }
      }
      Prop("haze") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.haze, value) { view.glass.haze = it }
      }
      Prop("hazeBlur") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.hazeBlur, value) { view.glass.hazeBlur = it }
      }
      Prop("refraction") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.refraction, value) { view.glass.refraction = it }
      }
      Prop("bevel") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.bevel, value) { view.glass.bevel = it }
      }
      Prop("saturation") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.saturation, value) { view.glass.saturation = it }
      }
      Prop("brightness") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.brightness, value) { view.glass.brightness = it }
      }
      Prop("rim") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.rim, value) { view.glass.rim = it }
      }
      Prop("rimWidth") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.rimWidth, value) { view.glass.rimWidth = it }
      }
      Prop("rimTail") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.rimTail, value) { view.glass.rimTail = it }
      }
      Prop("rimFocus") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.rimFocus, value) { view.glass.rimFocus = it }
      }
      Prop("rimAdded") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.rimAdded, value) { view.glass.rimAdded = it }
      }
      Prop("hairline") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.hairline, value) { view.glass.hairline = it }
      }
      Prop("hairlineSide") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.hairlineSide, value) { view.glass.hairlineSide = it }
      }
      Prop("dispersion") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.dispersion, value) { view.glass.dispersion = it }
      }
      Prop("fallbackColor") { view: T3GlassView, value: Int? ->
        val next = value ?: 0
        view.setProp(view.glass.fallbackColor, next) { view.glass.fallbackColor = it }
      }
      Prop("shadowOpacity") { view: T3GlassView, value: Float ->
        view.setProp(view.glass.shadowOpacity, value) { view.glass.shadowOpacity = it }
      }
    }
  }
}

/**
 * Liquid glass over a [T3GlassTargetView], after FlClash's iOS 27 glass (see [GlassShaders]): the
 * target's recorded content, registered with the screen behind this view, laid out in one atlas
 * (full-resolution sharp copy + optional half-resolution hazed copy) and bent, tinted and lit by
 * one shader (API 33+). Without a target or below API 31 it paints [GlassStyle.fallbackColor].
 */
class T3GlassView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal class GlassStyle {
    var cornerRadius = -1f
    var tint = 0
    var contrast = 0f
    // Frost sigmas in dp.
    var blur = 2.5f
    var haze = 0f
    var hazeBlur = 0f
    var refraction = 60f
    var bevel = 20f
    var saturation = 1.5f
    var brightness = 1f
    var rim = 0.6f
    var rimWidth = 1.3f
    var rimTail = 0f
    var rimFocus = 0f
    var rimAdded = 0f
    var hairline = 0f
    var hairlineSide = 0f
    var dispersion = 0f
    var fallbackColor = 0
    var shadowOpacity = 0f
  }

  private val density = resources.displayMetrics.density
  internal val glass = GlassStyle()
  private var targetTag: Int? = null
  private var target: GlassTargetLayout? = null
  private val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
  private val atlas: RenderNode? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) RenderNode("T3GlassAtlas") else null
  private val sharp: RenderNode? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) RenderNode("T3GlassSharp") else null
  private val hazed: RenderNode? =
    if (modern) RenderNode("T3GlassHaze") else null
  private val pane: RuntimeShader? = if (modern) RuntimeShader(GlassShaders.PANE) else null
  private var recorded = false
  private val recordedMatrix = Matrix()
  private var recordedWidth = -1
  private var recordedHeight = -1
  private var effectStale = true
  private val glassMatrix = Matrix()
  private val targetMatrix = Matrix()
  private val mapping = Matrix()
  private val rect = RectF()
  private val outline = Path()
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { blendMode = BlendMode.PLUS }
  private val glowMatrix = Matrix()
  private val glowShader by lazy { newGlowShader() }
  private val clearPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
  }

  // A press lights the pane from the finger, brightest under it, and spreads out as it fades.
  private var press = 0f
  private var pressing = false
  private var touchX = Float.NaN
  private var touchY = Float.NaN
  private var pressAnimator: ValueAnimator? = null

  // Re-recording the backdrop does not invalidate this view: its display list references the atlas,
  // so the frame being drawn picks up the new content without scheduling another one.
  private val preDraw = ViewTreeObserver.OnPreDrawListener {
    syncBackdrop()
    true
  }

  init {
    setWillNotDraw(false)
    clipChildren = false
  }

  internal inline fun <T> setProp(current: T, next: T, assign: (T) -> Unit) {
    if (current == next) return
    assign(next)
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

  /** Lights the pane from (x, y) in its own pixels while held; nulls let go. */
  internal fun setPressLocal(x: Float?, y: Float?) {
    val down = x != null && y != null
    if (down) {
      touchX = x!!
      touchY = y!!
    }
    if (down == pressing) {
      invalidate()
      return
    }
    pressing = down
    pressAnimator?.cancel()
    pressAnimator = ValueAnimator.ofFloat(press, if (down) 1f else 0f).apply {
      duration = if (down) 120L else 360L
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        press = it.animatedValue as Float
        invalidate()
      }
      start()
    }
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
    // Leaving the window drops the nodes' offscreen layers, and the effects set on them did not come
    // back when a screen returned (the glass showed its tint over sharp content), so set them again.
    effectStale = true
    recorded = false
    resolveTarget()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(preDraw)
    pressAnimator?.cancel()
    discard()
    target = null
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    // Backgrounding the app destroys the window's hardware resources, our nodes' display lists
    // among them, while this view still believes it recorded them: the glass came back as bare
    // tint. Record everything again when the window shows.
    if (visibility == View.VISIBLE) {
      effectStale = true
      recorded = false
      invalidate()
    }
  }

  private fun discard() {
    atlas?.discardDisplayList()
    sharp?.discardDisplayList()
    hazed?.discardDisplayList()
    recorded = false
  }

  private fun radius(): Float {
    val half = min(width, height) / 2f
    return if (glass.cornerRadius < 0f) half else min(glass.cornerRadius * density, half)
  }

  private fun usesHaze(): Boolean = modern && glass.haze > 0f && glass.hazeBlur > 0f

  // Sharp copy only needs room for its own blur + dispersion; when pill uses blur=0 and hazeBlur=15.6,
  // keeping sharp padding minimal avoids wasting >160px of offscreen margin on every side.
  private fun sharpPadding(): Int {
    val sigma =
      (if (modern) glass.blur else max(glass.blur, glass.hazeBlur * glass.haze)) * density
    return ceil(sigma * 3f + glass.dispersion * density + 2f).toInt()
  }

  // Haze runs at half resolution (4x fewer pixels and half the blur radius).
  private fun hazePadding(): Int {
    val sigma = glass.hazeBlur * density * HAZE_SCALE
    return ceil(sigma * 3f + 2f).toInt()
  }

  private fun liveBackdrop(): Boolean =
    atlas != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && resolveTarget()?.renderNode != null

  // Whether a node lost its display list behind our back, as trimming hardware resources does.
  private fun lostRecording(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
    if (atlas?.hasDisplayList() == false || sharp?.hasDisplayList() == false) return true
    return usesHaze() && hazed?.hasDisplayList() == false
  }

  private fun syncBackdrop() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    if (!isShown) return
    val atlas = atlas ?: return
    val sharp = sharp ?: return
    val target = resolveTarget()
    val source = target?.renderNode
    if (target == null || source == null || width == 0 || height == 0) {
      if (recorded) {
        discard()
        invalidate()
      }
      return
    }
    // Registered through every transform between here and the window, so a pane that swells under
    // a press still shows what lies right behind it.
    glassMatrix.reset()
    transformMatrixToGlobal(glassMatrix)
    targetMatrix.reset()
    target.transformMatrixToGlobal(targetMatrix)
    if (!glassMatrix.invert(mapping)) return
    mapping.preConcat(targetMatrix)
    if (!recorded) invalidate()
    if (recorded && !effectStale && mapping == recordedMatrix &&
      width == recordedWidth && height == recordedHeight && !lostRecording()
    ) {
      return
    }
    val sharpPad = sharpPadding()
    val haze = usesHaze()
    val sharpW = width + 2 * sharpPad
    val sharpH = height + 2 * sharpPad
    recordCopy(sharp, source, sharpPad, sharpW, sharpH, 0, 1f)

    var hazePad = 0
    var hazeW = 0
    var hazeH = 0
    if (haze) {
      hazePad = hazePadding()
      hazeW = ceil(width * HAZE_SCALE).toInt() + 2 * hazePad
      hazeH = ceil(height * HAZE_SCALE).toInt() + 2 * hazePad
      recordCopy(hazed!!, source, hazePad, hazeW, hazeH, sharpH, HAZE_SCALE)
    }
    val atlasW = if (haze) max(sharpW, hazeW) else sharpW
    val atlasH = if (haze) sharpH + hazeH else sharpH
    atlas.setPosition(0, 0, atlasW, atlasH)
    val canvas = atlas.beginRecording()
    try {
      canvas.drawRenderNode(sharp)
      if (haze) canvas.drawRenderNode(hazed!!)
    } finally {
      atlas.endRecording()
    }
    if (effectStale || width != recordedWidth || height != recordedHeight) {
      applyEffects(
        sharpPad = sharpPad.toFloat(),
        hazeOriginX = hazePad.toFloat(),
        hazeOriginY = (sharpH + hazePad).toFloat(),
        haze = haze,
      )
      effectStale = false
    }
    recorded = true
    recordedMatrix.set(mapping)
    recordedWidth = width
    recordedHeight = height
  }

  private fun recordCopy(
    node: RenderNode,
    source: RenderNode,
    pad: Int,
    w: Int,
    h: Int,
    top: Int,
    scale: Float,
  ) {
    node.setPosition(0, top, w, top + h)
    val canvas = node.beginRecording()
    try {
      // Where the pane reaches past the target (a bar over the status bar, the target's edge) the
      // blur would fade to transparent and let sharp content through; an opaque fallback is what
      // the page would show there.
      if (Color.alpha(glass.fallbackColor) == 255) canvas.drawColor(glass.fallbackColor)
      canvas.translate(pad.toFloat(), pad.toFloat())
      if (scale != 1f) canvas.scale(scale, scale)
      canvas.concat(mapping)
      canvas.drawRenderNode(source)
    } finally {
      node.endRecording()
    }
  }

  private fun blurEffect(sigmaDp: Float): RenderEffect? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null
    // RenderEffect takes a radius, which the platform turns into sigma = 0.57735 r + 0.5.
    val sigma = sigmaDp * density
    if (sigma <= 0.5f) return null
    val radius = (sigma - 0.5f) / 0.57735f
    return RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP)
  }

  private fun applyEffects(
    sharpPad: Float,
    hazeOriginX: Float,
    hazeOriginY: Float,
    haze: Boolean,
  ) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val shader = pane
    if (!modern || shader == null) {
      // No runtime shaders: a plain frost under the tint.
      sharp?.setRenderEffect(blurEffect(max(glass.blur, glass.hazeBlur * glass.haze)))
      atlas?.setRenderEffect(null)
      return
    }
    sharp?.setRenderEffect(blurEffect(glass.blur))
    hazed?.setRenderEffect(if (haze) blurEffect(glass.hazeBlur * HAZE_SCALE) else null)
    val tint = glass.tint
    shader.setFloatUniform("uOrigin", sharpPad, sharpPad)
    shader.setFloatUniform("uHazeOrigin", if (haze) hazeOriginX else 0f, if (haze) hazeOriginY else 0f)
    shader.setFloatUniform("uHazeScale", if (haze) HAZE_SCALE else 1f)
    shader.setFloatUniform("uSize", width.toFloat(), height.toFloat())
    shader.setFloatUniform("uRadius", radius())
    shader.setFloatUniform("uOptics", glass.bevel * density, glass.refraction * density)
    shader.setFloatUniform("uColor", glass.saturation, glass.brightness)
    shader.setFloatUniform(
      "uTint",
      Color.red(tint) / 255f,
      Color.green(tint) / 255f,
      Color.blue(tint) / 255f,
      Color.alpha(tint) / 255f,
    )
    shader.setFloatUniform("uContrast", glass.contrast)
    shader.setFloatUniform("uHaze", if (haze) glass.haze else 0f)
    shader.setFloatUniform("uRim", glass.rim, glass.rimWidth * density, glass.rimTail, glass.rimFocus)
    shader.setFloatUniform("uRimAdded", glass.rimAdded)
    shader.setFloatUniform("uHairline", glass.hairline, glass.hairlineSide)
    shader.setFloatUniform("uDispersion", glass.dispersion * density)
    shader.setFloatUniform("uPx", density)
    atlas?.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "content"))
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
      if (!recorded || lostRecording()) {
        recorded = false
        syncBackdrop()
      }
      val pad = sharpPadding().toFloat()
      val save = canvas.save()
      canvas.clipPath(outline)
      canvas.translate(-pad, -pad)
      atlas?.let { canvas.drawRenderNode(it) }
      canvas.restoreToCount(save)
      if (!modern && Color.alpha(glass.tint) > 0) {
        fillPaint.color = glass.tint
        canvas.drawRoundRect(rect, radius, radius, fillPaint)
      }
    } else {
      val fill = glass.fallbackColor.takeIf { it != 0 } ?: glass.tint
      if (Color.alpha(fill) > 0) {
        fillPaint.color = fill
        canvas.drawRoundRect(rect, radius, radius, fillPaint)
      }
    }
    drawGlow(canvas)
  }

  // FlClash lights a pressed pane by press * 0.16 at the finger over a reach of its height / sqrt 2,
  // which spreads to four times that as the press fades.
  private fun drawGlow(canvas: Canvas) {
    if (press <= 0.001f) return
    val strength = press * 0.16f
    val reach = max(height / sqrt(2f) * (1f + if (pressing) 0f else 3f * (1f - press)), 1f)
    val cx = if (touchX.isNaN()) width / 2f else touchX
    val cy = if (touchY.isNaN()) height / 2f else touchY
    // One unit gradient, placed and scaled per frame, its strength carried by the paint's alpha.
    glowMatrix.setScale(reach * 2.5f, reach * 2.5f)
    glowMatrix.postTranslate(cx, cy)
    glowShader.setLocalMatrix(glowMatrix)
    glowPaint.shader = glowShader
    glowPaint.alpha = (strength * 255f).toInt().coerceIn(0, 255)
    val save = canvas.save()
    canvas.clipPath(outline)
    canvas.drawRect(rect, glowPaint)
    canvas.restoreToCount(save)
  }

  private fun drawShadow(canvas: Canvas, radius: Float) {
    if (glass.shadowOpacity <= 0f) return
    val blur = 18f * density
    val dy = 3f * density
    shadowPaint.color = Color.argb((glass.shadowOpacity * 255).toInt().coerceIn(0, 255), 0, 0, 0)
    if (shadowPaint.maskFilter == null) shadowPaint.maskFilter = BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL)
    // The pane is see-through, so the shadow must stay off it. Clipping the pane out costs nothing;
    // clearing it from an offscreen layer cost a layer per glass view every frame.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val save = canvas.save()
      canvas.clipOutPath(outline)
      canvas.translate(0f, dy)
      canvas.drawRoundRect(rect, radius, radius, shadowPaint)
      canvas.restoreToCount(save)
      return
    }
    val save = canvas.saveLayer(-blur * 2, -blur * 2, width + blur * 2, height + blur * 2 + dy, null)
    canvas.translate(0f, dy)
    canvas.drawRoundRect(rect, radius, radius, shadowPaint)
    canvas.translate(0f, -dy)
    canvas.drawRoundRect(rect, radius, radius, clearPaint)
    canvas.restoreToCount(save)
  }

  private companion object {
    const val HAZE_SCALE = 0.5f

    // FlClash lights a pressed pane brightest at the finger, falling off as exp(-d²) over 2.5 reaches.
    private val GLOW_STOPS = floatArrayOf(0f, 0.25f, 0.5f, 0.75f, 1f)
    private val GLOW_COLORS = IntArray(GLOW_STOPS.size) { index ->
      val d = GLOW_STOPS[index] * 2.5f
      Color.argb((exp(-(d * d)) * 255f).toInt().coerceIn(0, 255), 255, 255, 255)
    }

    fun newGlowShader() = RadialGradient(0f, 0f, 1f, GLOW_COLORS, GLOW_STOPS, Shader.TileMode.CLAMP)
  }
}
