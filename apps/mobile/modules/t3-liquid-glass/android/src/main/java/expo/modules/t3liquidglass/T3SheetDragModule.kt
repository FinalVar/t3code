package expo.modules.t3liquidglass

import android.content.Context
import android.view.View
import androidx.coordinatorlayout.widget.CoordinatorLayout
import com.google.android.material.bottomsheet.BottomSheetBehavior
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class T3SheetDragModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3SheetDrag")
    View(T3SheetDragView::class) {
      Prop("locked") { view: T3SheetDragView, locked: Boolean -> view.locked = locked }
    }
  }
}

/**
 * Holds the bottom sheet around it in place while [locked]: a drag then only scrolls the content.
 * react-native-screens has no prop for this. Its `preventNativeDismiss` also blocks the back gesture.
 */
class T3SheetDragView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var locked = false
    set(value) {
      field = value
      apply()
    }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    apply()
  }

  private fun apply() {
    var view: View? = this
    while (view != null) {
      val behavior = (view.layoutParams as? CoordinatorLayout.LayoutParams)?.behavior
      if (behavior is BottomSheetBehavior<*>) {
        behavior.isDraggable = !locked
        return
      }
      view = view.parent as? View
    }
  }
}
