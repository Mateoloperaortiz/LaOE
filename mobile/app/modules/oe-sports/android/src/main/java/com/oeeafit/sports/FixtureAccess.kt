package com.oeeafit.sports

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Credencial del calendario: se revoca con la sesión, es de esta instalación y no entra en copias de seguridad. */
internal object FixtureAccess {
  private fun file(ctx: Context) = AtomicFile(File(ctx.noBackupFilesDir, "sports-widget.access"))
  @Synchronized private fun read(ctx: Context) =
    runCatching { JSONObject(file(ctx).openRead().bufferedReader().use { it.readText() }) }.getOrNull()

  @Synchronized fun store(ctx: Context, endpoint: String, token: String) {
    val file = file(ctx)
    if (token.isEmpty()) { file.delete(); return }
    val old = read(ctx)
    if (old?.optString("token") == token && old.optString("endpoint") == endpoint) return
    val stream = file.startWrite()
    try {
      val data = JSONObject().put("endpoint", endpoint).put("token", token)
      stream.write(data.toString().toByteArray(Charsets.UTF_8))
      file.finishWrite(stream)
    } catch (e: Exception) { file.failWrite(stream); throw e }
  }
  fun refresh(ctx: Context) {
    val access = read(ctx) ?: return
    val token = access.getString("token")
    val conn = URL(access.getString("endpoint")).openConnection() as HttpURLConnection
    try {
      conn.instanceFollowRedirects = false
      conn.connectTimeout = 3000
      conn.readTimeout = 4500
      conn.useCaches = false
      conn.setRequestProperty("Authorization", "Bearer $token")
      val status = conn.responseCode
      val fixtures = if (status == 200)
        JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).getJSONArray("fixtures") else null
      synchronized(this) {
        if (read(ctx)?.optString("token") != token) return
        if (status == 401 || status == 403) {
          file(ctx).delete()
          ctx.sportsPrefs().edit().remove("fixtures").apply()
        } else if (fixtures != null) ctx.sportsPrefs().edit().putString("fixtures", fixtures.toString()).apply()
      }
    } finally { conn.disconnect() }
  }
}
