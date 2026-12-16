<script setup lang="ts">
import { RouterLink } from 'vue-router'

import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_LAST_UPDATED,
  LEGAL_LAST_UPDATED_ISO,
  LEGAL_LOCATION,
  LEGAL_OPERATOR,
} from '../lib/legal'
</script>

<template>
  <article class="container narrow card legal">
    <header class="legal-header">
      <p class="eyebrow">Legal</p>
      <h1>Política de Privacidade</h1>
      <p class="muted">
        Última atualização:
        <time :datetime="LEGAL_LAST_UPDATED_ISO">{{ LEGAL_LAST_UPDATED }}</time>
      </p>
    </header>

    <section>
      <h2>1. Controlador e contato</h2>
      <p>
        O Amigo Secreto é operado por {{ LEGAL_OPERATOR }}, desenvolvedor individual em
        {{ LEGAL_LOCATION }}. Para dúvidas sobre esta política, solicitações relacionadas a dados
        pessoais ou exercício de direitos, entre em contato pelo e-mail
        <a :href="`mailto:${LEGAL_CONTACT_EMAIL}`">{{ LEGAL_CONTACT_EMAIL }}</a>.
      </p>
    </section>

    <section>
      <h2>2. Dados pessoais tratados</h2>
      <ul>
        <li>
          <strong>Login com Google:</strong> identificador da conta Google (<code>sub</code>), nome,
          endereço de e-mail, URL da foto de perfil e indicação de e-mail verificado. O aplicativo
          não recebe nem armazena sua senha do Google.
        </li>
        <li>
          <strong>Eventos e participantes:</strong> título, descrição opcional, local, data e hora
          (armazenadas em UTC), fuso horário, prazo para aceitar convites, nome e foto dos
          participantes, papéis e status de participação.
        </li>
        <li>
          <strong>Convites:</strong> e-mail opcional informado pelo organizador, status de entrega
          do e-mail e hash do token do link de convite. O token do link não é armazenado em texto
          legível.
        </li>
        <li>
          <strong>Sorteio:</strong> atribuições resultantes (quem tirou quem) e metadados do
          sorteio, como data, quantidade de participantes e algoritmo utilizado.
        </li>
        <li>
          <strong>E-mails do sorteio:</strong> seu endereço de e-mail, nome do evento, seu nome e o
          nome da pessoa que você vai presentear são compartilhados com o provedor de e-mail
          transacional (via Worker de e-mail do ambiente) para enviar o resultado do sorteio. O
          e-mail não inclui pistas nem o mapa completo de atribuições. A aplicação guarda apenas
          status, contadores e chave de idempotência do envio, sem armazenar o corpo da mensagem.
        </li>
        <li>
          <strong>Pistas e regras de presente:</strong> texto da pista (lista de desejos) de cada
          participante e faixa de valores em reais (mínimo e máximo) definida pelo organizador. As
          pistas ficam visíveis somente para participantes confirmados do evento; a faixa de valores
          também aparece na prévia do convite.
        </li>
        <li>
          <strong>Sessão:</strong> token opaco no cookie essencial
          <code>amigo_secreto_session</code>. Apenas o hash SHA-256 do token é persistido no banco,
          com validade de 30 dias em produção (6 horas em staging) ou até o logout.
        </li>
        <li>
          <strong>Registros técnicos:</strong> logs operacionais não contêm tokens, e-mails, URLs de
          foto nem atribuições. A Cloudflare pode tratar dados técnicos como endereço IP e
          cabeçalhos de requisição para segurança, operação e desempenho.
        </li>
        <li>
          <strong>Ambiente de staging:</strong> protegido por Cloudflare Access com login Google e
          lista de e-mails autorizados. O Cloudflare Zero Trust pode registrar e-mails autorizados,
          eventos de login e endereços IP conforme as configurações da conta. Staging não deve
          conter dados pessoais reais de produção.
        </li>
      </ul>
    </section>

    <section>
      <h2>3. Finalidades e bases legais</h2>
      <p>Tratamos dados pessoais para as seguintes finalidades, com base na LGPD:</p>
      <ul>
        <li>
          <strong>Autenticação e sessão:</strong> permitir seu acesso à conta e manter a sessão
          ativa, conforme sua solicitação.
        </li>
        <li>
          <strong>Operação de eventos e sorteio:</strong> criar eventos, gerenciar convites,
          participantes e atribuições, conforme solicitado pelo organizador e pelos participantes.
        </li>
        <li>
          <strong>Pistas e faixa de valores:</strong> ajudar o grupo a combinar presentes, conforme
          solicitado pelo organizador e pelos participantes.
        </li>
        <li>
          <strong>Envio opcional de e-mail de convite:</strong> quando o organizador informa um
          e-mail e solicita o envio. O organizador declara ter base legal e autorização para
          informar os dados do convidado.
        </li>
        <li>
          <strong>Envio do resultado do sorteio por e-mail:</strong> entregar a cada participante
          apenas o nome da pessoa que ele vai presentear e o link do evento.
        </li>
        <li>
          <strong>Segurança e prevenção a abuso:</strong> proteger o serviço, investigar falhas e
          manter registros mínimos, com base em legítimo interesse.
        </li>
        <li>
          <strong>Cumprimento de obrigações legais ou exercício regular de direitos:</strong> quando
          aplicável.
        </li>
        <li>
          <strong>Consentimento:</strong> se algum tratamento específico depender de consentimento,
          ele será solicitado de forma clara e poderá ser revogado a qualquer momento.
        </li>
      </ul>
    </section>

    <section>
      <h2>4. Compartilhamento e operadores</h2>
      <ul>
        <li>
          <strong>Google:</strong> identidade e login via OAuth/OIDC. A foto de perfil é carregada
          diretamente pelo seu navegador a partir dos servidores do Google
          (<code>googleusercontent.com</code>).
        </li>
        <li>
          <strong>Cloudflare:</strong> hospedagem do Worker, banco de dados D1, armazenamento em
          nuvem R2, logs operacionais e Cloudflare Access em staging.
        </li>
        <li>
          <strong>Provedor de e-mail transacional:</strong> acionado pelo Worker de e-mail do
          ambiente para enviar convites solicitados pelo organizador e o resultado do sorteio a cada
          participante. O provedor aplica sua própria política de retenção.
        </li>
      </ul>
      <p>
        Não vendemos dados pessoais. Não usamos cookies de análise, pixels de publicidade,
        rastreadores ou scripts de terceiros. Google e Cloudflare podem processar dados fora do
        Brasil; esses provedores disponibilizam mecanismos contratuais e de adequação conforme seus
        termos e a legislação aplicável.
      </p>
    </section>

    <section>
      <h2>5. Retenção e exclusão</h2>
      <ul>
        <li>
          Um evento fica visível por <strong>90 dias após a data de início</strong>. Depois disso,
          um snapshot é arquivado no R2 com criptografia SSE-C (AES-256) e o evento é ocultado do
          aplicativo.
        </li>
        <li>
          Após <strong>mais 90 dias</strong>, o objeto arquivado e os registros do evento no banco
          de dados são excluídos. Se o arquivamento falhar, o evento não é ocultado.
        </li>
        <li>
          As pistas e a faixa de valores fazem parte do evento: entram no snapshot arquivado e são
          excluídas junto com os registros do evento.
        </li>
        <li>
          Os registros operacionais de envio dos e-mails do sorteio (status, contadores e chave de
          idempotência) são excluídos junto com os registros do evento.
        </li>
        <li>
          Conta, identidades de login e sessões não são excluídas pela retenção de eventos. Sessões
          expiram pelo prazo indicado, são revogadas no logout e registros expirados são limpos
          periodicamente.
        </li>
        <li>
          Você pode solicitar acesso, correção ou exclusão da sua conta e dos seus dados entrando em
          contato pelo e-mail acima. Como eventos são compartilhados, a exclusão de dados de um
          evento pode afetar o organizador e outros participantes e exigir coordenação.
        </li>
      </ul>
    </section>

    <section>
      <h2>6. Direitos do titular</h2>
      <p>Nos termos da Lei nº 13.709/2018 (LGPD), você pode solicitar:</p>
      <ul>
        <li>confirmação da existência de tratamento e acesso aos dados;</li>
        <li>correção de dados incompletos, inexatos ou desatualizados;</li>
        <li>
          anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em
          desconformidade;
        </li>
        <li>portabilidade, observados segredos comerciais e industriais;</li>
        <li>eliminação de dados tratados com consentimento, observadas obrigações legais;</li>
        <li>informação sobre compartilhamento de dados;</li>
        <li>revogação de consentimento e oposição a tratamentos não obrigatórios;</li>
        <li>petição perante a Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>
      <p>
        Para exercer seus direitos, escreva para
        <a :href="`mailto:${LEGAL_CONTACT_EMAIL}`">{{ LEGAL_CONTACT_EMAIL }}</a>. Podemos confirmar
        sua identidade antes de atender a solicitação e responderemos no prazo legal aplicável.
      </p>
    </section>

    <section>
      <h2>7. Segurança</h2>
      <p>
        Tokens de sessão e de convite são armazenados apenas como hash. O cookie de sessão é
        <code>HttpOnly</code> e <code>SameSite=Lax</code>, com o atributo <code>Secure</code> em
        conexões HTTPS. As respostas da API usam <code>Cache-Control: no-store</code> e cabeçalhos
        de segurança; os arquivos históricos no R2 usam criptografia SSE-C AES-256. Staging exige
        autenticação no Cloudflare Access. Nenhum método de segurança é infalível, mas adotamos
        medidas razoáveis para proteger os dados.
      </p>
    </section>

    <section>
      <h2>8. Cookies</h2>
      <p>
        Usamos apenas o cookie essencial <code>amigo_secreto_session</code> para manter você
        autenticado. Não há cookies de análise, publicidade ou rastreamento; por isso não exibimos
        banner de consentimento de cookies.
      </p>
    </section>

    <section>
      <h2>9. Crianças e dados sensíveis</h2>
      <p>
        O serviço não é direcionado a crianças. Não insira dados sensíveis, dados de crianças ou
        informações pessoais desnecessárias em títulos, descrições, locais, pistas ou faixas de
        valores. As pistas ficam visíveis aos participantes confirmados do evento. Ao inserir dados
        de outras pessoas, o organizador é responsável por ter base legal para isso e por
        informá-las.
      </p>
    </section>

    <section>
      <h2>10. Alterações desta política</h2>
      <p>
        Esta política pode ser atualizada para refletir mudanças no serviço ou na legislação. A data
        de última atualização será revisada e alterações relevantes serão comunicadas quando
        aplicável.
      </p>
    </section>

    <p class="legal-footer">
      <RouterLink to="/termos">Termos de Serviço</RouterLink> ·
      <RouterLink to="/">Voltar ao início</RouterLink>
    </p>
  </article>
</template>
