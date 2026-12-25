package com.oeeafit.sports

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.Date

internal fun Context.sportsPrefs() = getSharedPreferences("oe.sports", Context.MODE_PRIVATE)

internal fun Context.matchIntent(id: String?): PendingIntent {
  val uri = Uri.Builder().scheme("mioe").authority("deportes").apply {
    if (id != null) appendPath(id)
  }.build()
  val intent = Intent(Intent.ACTION_VIEW, uri).setPackage(packageName)
  return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}

class SportsWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
    update(ctx, manager, ids)
    val pending = goAsync()
    Thread {
      try {
        runCatching { FixtureAccess.refresh(ctx) }
        update(ctx, manager, ids)
      } finally { pending.finish() }
    }.start()
  }
  companion object {
    fun refresh(ctx: Context) {
      val manager = AppWidgetManager.getInstance(ctx)
      update(ctx, manager, manager.getAppWidgetIds(ComponentName(ctx, SportsWidget::class.java)))
    }
    private fun update(ctx: Context, manager: AppWidgetManager, ids: IntArray) {
      val fixtures = JSONArray(ctx.sportsPrefs().getString("fixtures", "[]"))
      val now = System.currentTimeMillis() / 1000.0
      val next = (0 until fixtures.length()).map { fixtures.getJSONObject(it) }
        .filter { it.getDouble("startsAt") > now }.minByOrNull { it.getDouble("startsAt") }
      val view = RemoteViews(ctx.packageName, R.layout.sports_widget)
      view.setTextViewText(R.id.sports_title, next?.getString("title") ?: ctx.getString(R.string.sports_empty))
      view.setViewVisibility(R.id.sports_when, if (next != null) View.VISIBLE else View.GONE)
      view.setViewVisibility(R.id.sports_detail, if (next != null) View.VISIBLE else View.GONE)
      if (next != null) {
        val date = Date((1000 * next.getDouble("startsAt")).toLong())
        val whenText = SimpleDateFormat("d MMM · HH:mm", Locale.forLanguageTag("es-CO"))
        whenText.timeZone = TimeZone.getTimeZone("America/Bogota")
        view.setTextViewText(R.id.sports_when, whenText.format(date))
        view.setTextViewText(R.id.sports_detail, next.getString("detail"))
      }
      view.setOnClickPendingIntent(R.id.sports_card, ctx.matchIntent(next?.getString("id")))
      manager.updateAppWidget(ids, view)
    }
  }
}
