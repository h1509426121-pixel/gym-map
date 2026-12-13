// The previous Cordova app served /gym-map/. Capacitor serves the bundled app at
// / on the same origin. Keep the recovery cache and local records for rollback.
const legacyScope = 'https://h1509426121-pixel.github.io/gym-map/'

export async function retireLegacyWorker(origin, workers) {
  if (origin !== new URL(legacyScope).origin || !workers?.getRegistration) return false
  const registration = await workers.getRegistration(legacyScope)
  if (registration?.scope !== legacyScope) return false
  const scripts = [registration.active, registration.waiting, registration.installing].filter(Boolean)
  if (!scripts.length || !scripts.every(worker => worker.scriptURL === legacyScope + 'sw.js')) return false
  return registration.unregister()
}
