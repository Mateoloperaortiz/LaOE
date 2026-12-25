package com.oeeafit.sports

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

internal object SportsScore {
  private const val CHANNEL = "oe-sport"
  private const val NUMBER = 1
  @Synchronized fun setFollowed(ctx: Context, ids: Set<String>) {
    val prefs = ctx.sportsPrefs()
    val old = prefs.getStringSet("following", emptySet()).orEmpty()
    val edit = prefs.edit().putStringSet("following", ids)
    for (id in old - ids) {
      manager(ctx).cancel(id, NUMBER)
      edit.remove("version.$id")
    }
    edit.apply()
  }
  fun channel(ctx: Context) {
    val channel = NotificationChannel(CHANNEL, ctx.getString(R.string.sports_channel), NotificationManager.IMPORTANCE_DEFAULT)
    channel.setSound(null, null)
    channel.enableVibration(false)
    manager(ctx).createNotificationChannel(channel)
  }
  private fun manager(ctx: Context) = ctx.getSystemService(NotificationManager::class.java)
  @Synchronized fun apply(ctx: Context, id: String, version: Int, status: String, title: String, score: String, detail: String) {
    val prefs = ctx.sportsPrefs()
    if (id !in prefs.getStringSet("following", emptySet()).orEmpty()) return
    val prior = prefs.getInt("version.$id", -1)
    if (version <= prior) return
    val manager = manager(ctx)
    // Un resultado final cargado después del partido no abre una transmisión que nunca estuvo en vivo.
    if (status == "ended" || (status == "final" && prior < 0)) {
      manager.cancel(id, NUMBER)
    } else {
      if (!manager.areNotificationsEnabled()) return
      channel(ctx)
      val live = status == "live"
      val builder = NotificationCompat.Builder(ctx, CHANNEL)
        .setSmallIcon(R.drawable.ic_sport_match).setContentTitle("$title  $score")
        .setContentText(detail).setContentIntent(ctx.matchIntent(id))
        .setOnlyAlertOnce(true).setShowWhen(false).setOngoing(live).setAutoCancel(!live)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      if (live) {
        builder.setTimeoutAfter(4 * 3600_000L).setRequestPromotedOngoing(true)
        if (Build.VERSION.SDK_INT >= 36) builder.setShortCriticalText(score)
      } else builder.setTimeoutAfter(3600_000)
      manager.notify(id, NUMBER, builder.build())
    }
    prefs.edit().putInt("version.$id", version).apply()
  }
}
class SportsMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    if (data["kind"] != "oe-sport") {
      super.onMessageReceived(remoteMessage)
      return
    }
    val status = data["status"]?.takeIf { it in setOf("live", "final", "ended") } ?: return
    SportsScore.apply(this, data["matchId"] ?: return, data["version"]?.toIntOrNull() ?: return,
      status, data["title"].orEmpty(), data["score"].orEmpty(), data["detail"].orEmpty())
  }
}
