import { createRouter, createWebHistory } from 'vue-router'

import { bootstrapped, bootstrap, config, currentUser } from './lib/session'
import { googleLoginUrl } from './lib/api'

const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('./views/HomeView.vue'),
    meta: { title: 'Amigo Secreto — Sorteio privado de presentes' },
  },
  {
    path: '/painel',
    name: 'dashboard',
    component: () => import('./views/DashboardView.vue'),
    meta: { requiresAuth: true, title: 'Seus eventos — Amigo Secreto' },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('./views/LoginView.vue'),
    meta: { title: 'Entrar — Amigo Secreto' },
  },
  {
    path: '/events/new',
    name: 'event-create',
    component: () => import('./views/EventCreateView.vue'),
    meta: { requiresAuth: true, title: 'Novo evento — Amigo Secreto' },
  },
  {
    path: '/events/:eventId',
    name: 'event',
    component: () => import('./views/EventView.vue'),
    meta: { requiresAuth: true, title: 'Evento — Amigo Secreto' },
  },
  {
    path: '/invite/:token',
    name: 'invite',
    component: () => import('./views/InviteView.vue'),
    meta: { requiresAuth: true, authRedirect: true, title: 'Convite — Amigo Secreto' },
  },
  {
    path: '/privacidade',
    name: 'privacy',
    component: () => import('./views/PrivacyView.vue'),
    meta: { title: 'Política de Privacidade — Amigo Secreto' },
  },
  {
    path: '/termos',
    name: 'terms',
    component: () => import('./views/TermsView.vue'),
    meta: { title: 'Termos de Serviço — Amigo Secreto' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('./views/NotFoundView.vue'),
    meta: { title: 'Página não encontrada — Amigo Secreto' },
  },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.afterEach((to) => {
  document.title = typeof to.meta.title === 'string' ? to.meta.title : 'Amigo Secreto'
})

router.beforeEach(async (to) => {
  if (!bootstrapped.value) await bootstrap()

  if (!to.meta.requiresAuth || currentUser.value) return true

  // Invitation links go straight to Google when possible: the user lands back
  // on the confirmation screen after authenticating.
  if (to.meta.authRedirect && config.value?.googleLoginEnabled && !config.value.devLoginEnabled) {
    window.location.assign(googleLoginUrl(to.fullPath))
    return false
  }

  return { name: 'login', query: { returnTo: to.fullPath } }
})
