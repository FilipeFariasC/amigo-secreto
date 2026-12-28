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
      <h1>Termos de Serviço</h1>
      <p class="muted">
        Última atualização:
        <time :datetime="LEGAL_LAST_UPDATED_ISO">{{ LEGAL_LAST_UPDATED }}</time>
      </p>
    </header>

    <section>
      <h2>1. Quem somos</h2>
      <p>
        O Amigo Secreto é um serviço gratuito operado por {{ LEGAL_OPERATOR }}, desenvolvedor
        individual em {{ LEGAL_LOCATION }}. Contato:
        <a :href="`mailto:${LEGAL_CONTACT_EMAIL}`">{{ LEGAL_CONTACT_EMAIL }}</a>.
      </p>
    </section>

    <section>
      <h2>2. Aceitação dos termos</h2>
      <p>
        Ao acessar ou usar o Amigo Secreto, você concorda com estes Termos de Serviço e com a
        <RouterLink to="/privacy">Política de Privacidade</RouterLink>. Se não concordar, não
        utilize o serviço. Ao criar ou administrar um evento em nome de um grupo, você declara ter
        autorização para fazê-lo.
      </p>
    </section>

    <section>
      <h2>3. Descrição do serviço</h2>
      <p>
        O Amigo Secreto ajuda a organizar trocas de presentes no estilo amigo secreto: o organizador
        cria um evento, define data, local, prazo e, opcionalmente, uma faixa de valores em reais;
        cada participante pode deixar uma pista (lista de desejos); os convites usam links únicos; e
        o sorteio acontece quando o organizador decidir. Depois do sorteio, cada participante vê o
        próprio amigo secreto na página do evento e recebe o resultado por e-mail. O serviço não
        realiza pagamentos, entregas ou intermediação de presentes.
      </p>
    </section>

    <section>
      <h2>4. Conta e acesso</h2>
      <ul>
        <li>O acesso usa sua conta Google. Não armazenamos sua senha do Google.</li>
        <li>
          Mantenha sua conta Google segura; você é responsável pelas ações realizadas na sua sessão.
        </li>
        <li>A sessão expira em até 30 dias e pode ser encerrada pelo logout a qualquer momento.</li>
        <li>
          Não compartilhe links de convite com quem não deve participar do grupo. Os links são de
          uso único e expiram no prazo definido pelo organizador.
        </li>
      </ul>
    </section>

    <section>
      <h2>5. Responsabilidades do organizador</h2>
      <ul>
        <li>
          Informar dados verídicos do evento, incluindo data, hora local, fuso horário, local e
          prazo de aceitação.
        </li>
        <li>
          Ter base legal e autorização para informar e-mails de convidados e solicitar o envio de
          convites.
        </li>
        <li>
          Definir a faixa de valores com cuidado: ela é uma sugestão para o grupo, não um pagamento,
          e fica bloqueada após o sorteio.
        </li>
        <li>
          Não usar o serviço para spam, assédio, discriminação, fraude ou qualquer conteúdo ilícito.
        </li>
        <li>
          Entender que o sorteio exige no mínimo quatro participantes, pode ocorrer antes do prazo
          quando houver participantes suficientes e encerra os convites pendentes então existentes.
          O resultado fica visível na página do evento, mas os e-mails só são enviados depois que o
          organizador confirma o sorteio. Depois da confirmação, o evento fica bloqueado para novas
          alterações de dados, participantes, convites e sorteio; apenas o cancelamento permanece
          disponível.
        </li>
        <li>
          Entender que mudanças de participantes (entrada, saída ou remoção) depois do sorteio
          deixam o sorteio pendente até que o organizador refaça ou repare os nomes, e que um novo
          sorteio pode ser necessário antes da confirmação.
        </li>
        <li>
          Escolher com cuidado se o mapa completo de atribuições será exibido ao organizador. Essa
          opção fica bloqueada após o sorteio.
        </li>
        <li>
          Gerenciar participantes antes da confirmação do sorteio, quando necessário, e não inserir
          dados sensíveis ou desnecessários nos campos do evento.
        </li>
      </ul>
    </section>

    <section>
      <h2>6. Conduta dos participantes</h2>
      <p>
        Os participantes devem usar apenas a própria conta Google, respeitar a privacidade das
        atribuições recebidas e não tentar burlar controles de acesso, explorar falhas, automatizar
        a coleta de dados ou interferir no funcionamento do serviço. Ao deixar uma pista, não inclua
        dados sensíveis, conteúdo ilícito ou informações pessoais de terceiros; a pista fica visível
        para os participantes confirmados do evento. Vulnerabilidades devem ser comunicadas pelo
        e-mail de contato.
      </p>
    </section>

    <section>
      <h2>7. Conteúdo dos usuários</h2>
      <p>
        Você mantém a titularidade do conteúdo que cadastra. Ao usar o serviço, você concede apenas
        a autorização necessária para hospedar, processar e exibir esse conteúdo aos participantes
        do evento até os prazos de retenção. Podemos remover conteúdo ou suspender acesso quando
        houver violação destes termos ou risco à segurança e a terceiros.
      </p>
    </section>

    <section>
      <h2>8. Convites, e-mails e resultado do sorteio</h2>
      <p>
        O envio de e-mail de convite é opcional e depende de um provedor de e-mail. Se o envio
        falhar, o convite ainda é criado e o link é exibido ao organizador, que pode criar um novo
        convite. O organizador é responsável por conferir os destinatários e o prazo.
      </p>
      <p>
        O resultado do sorteio fica visível na página do evento assim que os nomes são sorteados.
        Depois que o organizador confirma o sorteio, cada participante recebe por e-mail apenas o
        nome da pessoa que vai presentear e o link do evento; pistas e o mapa completo de
        atribuições não são enviados por e-mail. Uma falha no envio não desfaz o sorteio, e o
        organizador pode verificar e reenviar e-mails pendentes ou falhos pela página do evento.
      </p>
    </section>

    <section>
      <h2>9. Retenção, encerramento e alterações</h2>
      <p>
        Os eventos, incluindo pistas e faixa de valores, seguem os prazos de retenção descritos na
        <RouterLink to="/privacy">Política de Privacidade</RouterLink> (90 dias visíveis e mais 90
        dias arquivados). A conta e os dados pessoais podem ser excluídos mediante solicitação pelo
        e-mail de contato, observadas obrigações legais e dados compartilhados em eventos. O acesso
        pode ser suspenso em caso de violação destes termos.
      </p>
    </section>

    <section>
      <h2>10. Disponibilidade e limitações</h2>
      <p>
        O serviço é fornecido no estado em que se encontra e pode sofrer manutenção, interrupções,
        mudanças de funcionalidades ou descontinuação. Não garantimos disponibilidade ininterrupta
        nem ausência de erros, nem nos responsabilizamos por falhas de serviços de terceiros, como
        Google, Cloudflare e provedores de e-mail.
      </p>
    </section>

    <section>
      <h2>11. Limitação de responsabilidade</h2>
      <p>
        Na máxima extensão permitida pela lei aplicável, não respondemos por danos indiretos, lucros
        cessantes, perda de oportunidade ou expectativas frustradas decorrentes do uso ou da
        impossibilidade de uso do serviço. Nada nestes termos afasta direitos irrenunciáveis
        previstos no Código de Defesa do Consumidor ou em outras normas obrigatórias.
      </p>
    </section>

    <section>
      <h2>12. Privacidade</h2>
      <p>
        O tratamento de dados pessoais é descrito na
        <RouterLink to="/privacy">Política de Privacidade</RouterLink>, que integra estes termos.
      </p>
    </section>

    <section>
      <h2>13. Legislação aplicável e foro</h2>
      <p>
        Estes termos são regidos pelas leis da República Federativa do Brasil. Fica eleito o foro de
        {{ LEGAL_LOCATION }}, ressalvadas as regras obrigatórias de competência, como o foro do
        domicílio do consumidor.
      </p>
    </section>

    <section>
      <h2>14. Atualizações</h2>
      <p>
        Estes termos podem ser atualizados para refletir mudanças no serviço ou na legislação. A
        data de última atualização será revisada e alterações relevantes serão comunicadas quando
        aplicável.
      </p>
    </section>

    <p class="legal-footer">
      <RouterLink to="/privacy">Política de Privacidade</RouterLink> ·
      <RouterLink to="/">Voltar ao início</RouterLink>
    </p>
  </article>
</template>
