package com.hisaab

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.view.WindowManager
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import androidx.core.app.NotificationCompat

class HisaabNotificationsModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "HisaabNotifications"

  @ReactMethod
  fun setWindowSecure(enabled: Boolean) {
    windowSecure = enabled
    val activity = reactContext.currentActivity ?: return
    activity.runOnUiThread {
      if (enabled) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }
  }

  @ReactMethod
  fun show(title: String, body: String) {
    val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(manager)
    val notification = NotificationCompat.Builder(reactContext, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setAutoCancel(true)
      .build()
    manager.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification)
  }

  companion object {
    const val CHANNEL_ID = "hisaab_default"
    @Volatile
    var windowSecure: Boolean = false

    fun ensureChannel(manager: NotificationManager) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val channel = NotificationChannel(CHANNEL_ID, "Hisaab", NotificationManager.IMPORTANCE_DEFAULT)
      manager.createNotificationChannel(channel)
    }
  }
}
