import { createApp } from 'vue'

import App from './App.vue'
import { router } from './router'
import { bootstrap, currentUser } from './lib/session'
import { onUnauthorized } from './lib/api'
import './styles.css'

const start = async (): Promise<void> => {
  await bootstrap()

  onUnauthorized(() => {
    currentUser.value = null
    const route = router.currentRoute.value
    if (route.meta.requiresAuth) {
      void router.push({ name: 'login', query: { returnTo: route.fullPath } })
    }
  })

  createApp(App).use(router).mount('#app')
}

void start()
