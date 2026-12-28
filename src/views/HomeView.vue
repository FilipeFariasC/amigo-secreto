<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { bootstrapError, currentUser } from '../lib/session'

const primaryTo = computed(() =>
  currentUser.value ? { name: 'dashboard' } : { name: 'login', query: { returnTo: '/events/new' } },
)

const primaryLabel = computed(() =>
  currentUser.value ? 'Ir para seus eventos' : 'Começar um Amigo Secreto',
)
</script>

<template>
  <div class="home-page">
    <figure class="hero-banner">
      <img
        src="/brand/hero-banner-full.webp"
        srcset="/brand/hero-banner-960.webp 960w, /brand/hero-banner-full.webp 1152w"
        sizes="(min-width: 1152px) 1152px, 100vw"
        width="1152"
        height="864"
        alt="Ilustração de amigos trocando presentes embrulhados: dois chegam com caixas, um entrega ajoelhado e uma pessoa sentada aplaude"
        fetchpriority="high"
      />
      <p v-if="bootstrapError" class="alert alert-warning hero-alert" role="alert">
        {{ bootstrapError }}
      </p>
    </figure>

    <div class="container home-page-sections">
      <section class="home-hero">
        <div class="home-hero-copy">
          <p class="eyebrow">Presentes entre amigos</p>
          <h1>Quem vai presentear quem?</h1>
          <p class="lead">
            Reúna seu grupo, combine as pistas e o valor do presente, e deixe o sorteio em segredo.
            Cada pessoa abre só o próprio envelope — o resto fica entre a gente.
          </p>
          <div class="hero-actions">
            <RouterLink :to="primaryTo" class="btn btn-primary btn-large">
              {{ primaryLabel }}
            </RouterLink>
            <RouterLink v-if="currentUser" :to="{ name: 'event-create' }" class="btn btn-ghost">
              Criar novo Amigo Secreto
            </RouterLink>
            <RouterLink v-else :to="{ name: 'login' }" class="btn btn-ghost">
              Já tenho conta
            </RouterLink>
          </div>
          <p class="hero-note">Login com Google · convites únicos · sorteio feito uma vez só</p>
        </div>
      </section>

      <section class="home-section" aria-labelledby="how-heading">
        <div class="section-intro">
          <p class="eyebrow">Como funciona</p>
          <h2 id="how-heading">Três passos, uma surpresa</h2>
        </div>
        <div class="step-grid">
          <article class="step-card card gift-tag">
            <span class="step-number" aria-hidden="true">01</span>
            <h3>Convide o grupo</h3>
            <p class="muted">
              Crie o evento, combine data, local e prazo. Cada convite é um link único, de uso
              único.
            </p>
          </article>
          <article class="step-card card gift-tag">
            <span class="step-number" aria-hidden="true">02</span>
            <h3>Combinem as pistas</h3>
            <p class="muted">
              Cada participante deixa uma pista do que gostaria de ganhar. O organizador pode
              combinar uma faixa de presente em reais.
            </p>
          </article>
          <article class="step-card card gift-tag">
            <span class="step-number" aria-hidden="true">03</span>
            <h3>Abra seu envelope</h3>
            <p class="muted">
              Quando houver participantes suficientes, o organizador sorteia os nomes. Cada pessoa
              descobre apenas o próprio amigo secreto; os e-mails saem depois que o organizador
              confirma o sorteio.
            </p>
          </article>
        </div>
      </section>

      <section class="home-section home-feature-grid" aria-labelledby="rules-heading">
        <div class="gift-card feature-card">
          <p class="eyebrow">Regras claras</p>
          <h2 id="rules-heading">Pistas e valor combinados</h2>
          <p>
            Deixe uma pista do que gostaria de ganhar e combine uma faixa de presente em reais. Tudo
            fica organizado na página do evento, longe das decorações.
          </p>
          <ul class="feature-list">
            <li>Cada participante deixa a própria pista.</li>
            <li>O organizador define a faixa de valores antes do sorteio.</li>
            <li>No dia do sorteio, o envelope só abre para você.</li>
          </ul>
        </div>

        <div class="card feature-card gift-tag">
          <p class="eyebrow">Privacidade primeiro</p>
          <h2>O segredo fica entre a gente</h2>
          <p class="muted">
            Por padrão, ninguém vê quem tirou quem — nem o organizador. Sem anúncios, sem
            rastreadores.
          </p>
          <ul class="feature-list">
            <li>Links de convite com hash no banco.</li>
            <li>Sessão segura e dados mínimos.</li>
            <li>Eventos ficam 90 dias visíveis e depois são arquivados com segurança.</li>
          </ul>
          <p class="feature-link">
            <RouterLink to="/privacy">Ler a Política de Privacidade</RouterLink>
          </p>
        </div>
      </section>

      <section class="home-cta gift-card" aria-labelledby="cta-heading">
        <p class="eyebrow">Prepare o envelope</p>
        <h2 id="cta-heading">Seu amigo secreto começa com um convite.</h2>
        <p>Sem sorteio repetido, sem pistas vazando. Só a surpresa combinada.</p>
        <RouterLink :to="primaryTo" class="btn btn-primary btn-large">
          {{ primaryLabel }}
        </RouterLink>
      </section>
    </div>
  </div>
</template>
