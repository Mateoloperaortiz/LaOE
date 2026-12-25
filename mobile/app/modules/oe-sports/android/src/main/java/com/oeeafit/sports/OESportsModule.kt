package com.oeeafit.sports

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

class OESportsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OESports")
    AsyncFunction("channel") { SportsScore.channel(requireNotNull(appContext.reactContext)) }
    AsyncFunction("setWidgetAccess") { endpoint: String, token: String ->
      FixtureAccess.store(requireNotNull(appContext.reactContext), endpoint, token)
    }
    AsyncFunction("setFixtures") { encoded: String ->
      val ctx = requireNotNull(appContext.reactContext)
      if (ctx.sportsPrefs().getString("fixtures", null) != encoded) {
        ctx.sportsPrefs().edit().putString("fixtures", encoded).apply()
        SportsWidget.refresh(ctx)
      }
    }
    AsyncFunction("reconcile") { encoded: String ->
      val ctx = requireNotNull(appContext.reactContext)
      val rows = JSONArray(encoded)
      val followed = (0 until rows.length()).map { rows.getJSONObject(it) }
      SportsScore.setFollowed(ctx, followed.map { it.getString("id") }.toSet())
      for (row in followed) {
        val state = row.optJSONObject("state") ?: continue
        SportsScore.apply(ctx, row.getString("id"), state.getInt("version"), row.getString("status"),
          state.getString("title"), state.getString("score"), state.getString("detail"))
      }
      emptyList<Map<String, String>>()
    }
  }
}
