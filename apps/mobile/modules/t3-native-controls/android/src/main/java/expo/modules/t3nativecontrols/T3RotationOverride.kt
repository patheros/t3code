package expo.modules.t3nativecontrols

import android.app.Activity
import android.content.pm.ActivityInfo

/**
 * Phones are held in portrait. A screen such as the image viewer unlocks rotation while open;
 * MainActivity (withAndroidTabletOrientation) reads this when it re-applies its orientation.
 */
object T3RotationOverride {
  @JvmStatic
  var unlocked = false
    private set

  fun set(activity: Activity, unlocked: Boolean) {
    this.unlocked = unlocked
    activity.requestedOrientation =
      if (unlocked || activity.resources.configuration.smallestScreenWidthDp >= 600) {
        ActivityInfo.SCREEN_ORIENTATION_FULL_USER
      } else {
        ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      }
  }
}
