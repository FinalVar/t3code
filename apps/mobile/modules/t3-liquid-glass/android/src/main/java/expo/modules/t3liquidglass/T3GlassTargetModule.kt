package expo.modules.t3liquidglass

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.RenderNode
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class T3GlassTargetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3GlassTarget")
    View(T3GlassTargetView::class) {}
  }
}

/**
 * Records its children into [renderNode] while drawing them, so glass views outside this subtree
 * can draw the same content again as their backdrop. A glass view inside it must not sample it:
 * the node would then contain itself.
 */
internal class GlassTargetLayout(context: Context) : FrameLayout(context) {
  val renderNode: RenderNode? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) RenderNode("T3GlassTarget") else null

  private var drawsOnce = false

  /**
   * A WebView draws itself on the render thread each time its display list is replayed, and every
   * glass pane replays the node: drawn more than once a frame it crashed that thread or locked it
   * up for good. In a layer the content is drawn once, and the page and the glass share the result.
   * The layer cannot sit on the WebView: scrolled into view by a parent, it stays blank.
   */
  override fun onDescendantInvalidated(child: View, target: View) {
    if (!drawsOnce && target is WebView && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      drawsOnce = true
      renderNode?.setUseCompositingLayer(true, null)
    }
    super.onDescendantInvalidated(child, target)
  }

  override fun dispatchDraw(canvas: Canvas) {
    val node = renderNode
    if (node == null || !canvas.isHardwareAccelerated || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      super.dispatchDraw(canvas)
      return
    }
    node.setPosition(0, 0, width, height)
    val recording = node.beginRecording(width, height)
    try {
      super.dispatchDraw(recording)
    } finally {
      node.endRecording()
    }
    canvas.drawRenderNode(node)
  }

  // React Native lays out the children.
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  @SuppressLint("MissingSuperCall")
  override fun requestLayout() = Unit
}

/**
 * Hosts [layout] and forwards React Native's children into it, like expo-blur's BlurTargetView.
 */
class T3GlassTargetView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal val layout = GlassTargetLayout(context)

  init {
    super.addView(layout, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  override fun addView(child: View?) {
    if (child === layout) super.addView(child) else layout.addView(child)
  }

  override fun addView(child: View?, index: Int) {
    if (child === layout) super.addView(child, index) else layout.addView(child, index)
  }

  override fun addView(child: View?, params: ViewGroup.LayoutParams?) {
    if (child === layout) super.addView(child, hostParams(params)) else layout.addView(child, params)
  }

  override fun addView(child: View?, index: Int, params: ViewGroup.LayoutParams?) {
    if (child === layout) {
      super.addView(child, index, hostParams(params))
    } else {
      layout.addView(child, index, params)
    }
  }

  override fun addView(child: View?, width: Int, height: Int) {
    if (child === layout) super.addView(child, width, height) else layout.addView(child, width, height)
  }

  override fun updateViewLayout(view: View?, params: ViewGroup.LayoutParams?) {
    if (view === layout) {
      super.updateViewLayout(view, hostParams(params))
    } else {
      layout.updateViewLayout(view, params)
    }
  }

  override fun removeView(view: View?) {
    if (view === layout) super.removeView(view) else layout.removeView(view)
  }

  override fun removeViewAt(index: Int) = layout.removeViewAt(index)

  override fun removeViews(start: Int, count: Int) = layout.removeViews(start, count)

  override fun removeViewsInLayout(start: Int, count: Int) = layout.removeViewsInLayout(start, count)

  override fun removeAllViews() = layout.removeAllViews()

  override fun removeAllViewsInLayout() = layout.removeAllViewsInLayout()

  override fun getChildCount(): Int = layout.childCount

  override fun getChildAt(index: Int): View? = layout.getChildAt(index)

  // Gesture handler's attached-view walk and react-native-screens' removal transitions rely on the
  // parent/child contract holding for the proxied children.
  override fun indexOfChild(child: View?): Int =
    if (child === layout) super.indexOfChild(child) else layout.indexOfChild(child)

  override fun startViewTransition(view: View?) {
    if (view === layout) super.startViewTransition(view) else layout.startViewTransition(view)
  }

  override fun endViewTransition(view: View?) {
    if (view === layout) super.endViewTransition(view) else layout.endViewTransition(view)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val width = MeasureSpec.getSize(widthMeasureSpec)
    val height = MeasureSpec.getSize(heightMeasureSpec)
    setMeasuredDimension(width, height)
    layout.measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
    )
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    layout.layout(0, 0, right - left, bottom - top)
  }

  private fun hostParams(params: ViewGroup.LayoutParams?): LayoutParams = when (params) {
    null -> LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    is LayoutParams -> params
    else -> LayoutParams(params)
  }
}
