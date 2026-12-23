/**
 * Textes légaux en portugais : traduction de fr.ts (la version française fait foi).
 * Même structure que fr.ts ; {{name}}, {{email}}, {{date}}, {{messageDays}} et {{n}} sont remplacés à l'affichage.
 */
import type { LegalContent } from './types'

const pt: LegalContent = {
  ui: {
    back: 'Voltar',
    lastUpdated: 'Última atualização: {{date}}',
    date: '23 de dezembro de 2026',
    publisher: 'Editor: {{name}}, empresa registada nos Estados Unidos. Contacto: {{email}}. Site: livekarea.app',
    hubTitle: 'Informações legais',
    otherPages: 'Leia também',
    translationNote: 'Este texto é uma tradução. Em caso de diferença, prevalece a versão em francês.',
    days: { one: '{{n}} dia', many: '{{n}} dias', other: '{{n}} dias' },
    messageDaysUnknown: 'um curto período fixado pela Karea',
    supportWhatsappUnknown: 'número indicado na aplicação',
    credits: { one: '{{n}} crédito', many: '{{n}} créditos', other: '{{n}} créditos' },
    withdrawalMinNone: 'nenhum',
    withdrawalMinUnknown: 'o montante indicado na página Créditos',
    shareUnknown: 'a parte indicada na aplicação',
    termsCharterPart: 'Primeira parte: Carta das criadoras',
    termsGeneralPart: 'Segunda parte: Termos gerais',
  },

  terms: {
    title: 'Termos de uso',
    summary: 'As regras da Karea: Carta das criadoras, idade mínima, conduta, tokens, créditos, níveis, tarefas, apadrinhamento, reembolsos e sanções.',
    intro:
      'Ao criar uma conta ou ao utilizar a Karea, aceita estes termos. Leia-os com atenção. Se não concordar, não utilize a Karea. Têm duas partes: a Carta das criadoras (primeira parte), para as mulheres que recebem chamadas, e os termos gerais (segunda parte), para todos os membros.',
    articles: [
      {
        title: '1. O serviço',
        blocks: [
          {
            type: 'p',
            text: 'A Karea é uma aplicação de encontros e de conversa entre adultos, centrada na videochamada. É editada por {{name}}. Permite ver uma galeria de perfis, fazer videochamadas (escolhendo uma pessoa ou ao acaso), trocar mensagens e oferecer presentes virtuais. As mulheres com o perfil verificado podem ganhar créditos e levantá-los.',
          },
        ],
      },
      {
        title: '2. Reservado a pessoas com 18 anos ou mais',
        blocks: [
          {
            type: 'p',
            text: 'A Karea é estritamente reservada a pessoas com 18 anos ou mais. Na inscrição, confirma-o assinalando a caixa « Aceito os Termos de uso e a Carta das criadoras ». A Karea pode pedir-lhe uma prova de idade a qualquer momento. A conta de uma pessoa menor de idade é encerrada definitivamente. Verifique também se a utilização da Karea é permitida no seu país.',
          },
        ],
      },
      {
        title: '3. A sua conta',
        blocks: [
          {
            type: 'list',
            items: [
              'Inscreve-se com um endereço de e-mail e uma senha, ou com a sua conta Google.',
              'Uma única conta por pessoa. É responsável pelo que é feito com a sua conta: mantenha a sua senha secreta.',
              'O género escolhido na inscrição é definitivo, porque determina o funcionamento da Karea. Indicar um género falso é uma fraude.',
              'O seu nome próprio e as suas fotos devem ser verdadeiramente seus e exatos. As fotos devem mostrar a sua própria pessoa.',
            ],
          },
        ],
      },
      {
        title: '4. Verificação dos perfis das mulheres',
        blocks: [
          {
            type: 'p',
            text: 'Para aparecer na galeria, receber chamadas e ganhar créditos, uma mulher deve submeter o seu perfil a verificação. Tira uma selfie ao vivo com a câmara. Essa selfie é comparada automaticamente com a sua foto de perfil; em caso de dúvida, a equipa da Karea analisa-a. Se a verificação for bem-sucedida, aparece um selo «verificado» no seu perfil. Mudar de foto de perfil retira o selo até uma nova verificação. O selo confirma apenas que a pessoa se parece com a sua foto: não garante as suas intenções.',
          },
        ],
      },
      {
        title: '5. Regras de conduta',
        blocks: [
          { type: 'p', text: 'Na Karea, é estritamente proibido:' },
          {
            type: 'list',
            items: [
              'mostrar nudez, nas fotos, nas mensagens ou nas chamadas;',
              'publicar, mostrar ou pedir conteúdo sexual, ou propor serviços sexuais;',
              'propor ou procurar um serviço de acompanhantes ou de prostituição;',
              'burlar: pedir dinheiro, fazer chantagem, prometer um ganho ou um investimento, inventar uma urgência;',
              'assediar: insultar, ameaçar, humilhar, fazer comentários de ódio, insistir depois de uma recusa;',
              'fazer participar uma pessoa com menos de 18 anos, mesmo em segundo plano;',
              'gravar, filmar ou capturar uma chamada ou uma conversa, e divulgá-las;',
              'criar um perfil falso, utilizar as fotos de outra pessoa ou fazer-se passar por alguém;',
              'fazer publicidade, enviar spam ou atrair os membros para outros serviços pagos;',
              'fazer batota para obter tokens, créditos, recompensas de tarefas ou bónus de apadrinhamento (contas falsas, chamadas falsas, chamadas combinadas…);',
              'contornar uma sanção, por exemplo criando uma nova conta.',
            ],
          },
          {
            type: 'p',
            text: 'Estas regras aplicam-se também durante as videochamadas, mesmo que não sejam gravadas.',
          },
        ],
      },
      {
        title: '6. Os tokens',
        blocks: [
          {
            type: 'p',
            text: 'Os tokens são a moeda virtual da Karea. Servem para pagar as videochamadas e os presentes. Podem ser comprados em pacotes, aos preços e com os meios de pagamento indicados na aplicação no momento da compra, ou ser oferecidos pela Karea (bónus, gestos de boa vontade da equipa). A Karea nunca guarda nenhum número de cartão bancário.',
          },
          {
            type: 'list',
            items: [
              'Chamada com uma pessoa escolhida: o preço por minuto é indicado no perfil dela antes da chamada. É fixado no início da chamada.',
              'Chamada aleatória (Aleatório): o preço é indicado na página Aleatório. É pago pelo homem, seja qual for a pessoa que inicia a chamada.',
              'Os tokens são debitados durante a chamada. A chamada termina quando o saldo deixa de ser suficiente.',
              'Presentes: os homens podem oferecer presentes às mulheres, nas mensagens ou durante uma chamada. Um presente enviado é definitivo.',
            ],
          },
          {
            type: 'p',
            text: 'Os tokens não têm qualquer valor fora da Karea. Não podem ser revendidos, nem transferidos para outra pessoa, nem trocados por dinheiro.',
          },
        ],
      },
      {
        title: '7. Os créditos das mulheres e os levantamentos',
        blocks: [
          {
            type: 'p',
            text: 'Uma mulher verificada recebe créditos quando lhe ligam e quando lhe oferecem presentes. A parte que recebe e o valor dos créditos no momento do levantamento são indicados na aplicação.',
          },
          {
            type: 'list',
            items: [
              'Os levantamentos são feitos para os meios propostos na aplicação (por exemplo, Mobile Money). Pode aplicar-se um montante mínimo.',
              'Os créditos pedidos são descontados do saldo logo no momento do pedido. A equipa da Karea verifica o pedido e depois efetua o pagamento.',
              'Se um pedido for recusado, os créditos são devolvidos.',
              'A Karea pode bloquear ou recusar um levantamento em caso de suspeita de fraude, e anular os créditos obtidos com batota.',
              'As mulheres não são trabalhadoras assalariadas da Karea. Cada uma é responsável por declarar os seus rendimentos, se a lei do seu país o exigir.',
            ],
          },
        ],
      },
      {
        title: '8. Os níveis',
        blocks: [
          {
            type: 'list',
            items: [
              'O nível de uma mulher é calculado automaticamente com base nos créditos ganhos durante a semana em curso ou a semana anterior (de segunda-feira a domingo, hora de Kinshasa).',
              'Cada nível desbloqueia um preço máximo por minuto. Ela própria escolhe o seu preço entre os dos níveis que alcançou e pode alterá-lo quando quiser.',
              'O nível não pode descer mais do que um nível por semana.',
              'A Karea pode, a título excecional, garantir um nível mínimo a uma mulher durante um período limitado.',
              'Os níveis, os créditos necessários e os preços são indicados na página Nível da aplicação e podem mudar.',
            ],
          },
        ],
      },
      {
        title: '9. As tarefas',
        blocks: [
          {
            type: 'p',
            text: 'As mulheres verificadas podem cumprir tarefas diárias ou semanais (tempo online, chamadas, respostas às mensagens, créditos da semana). Os objetivos e as recompensas são indicados na página Tarefas. Uma recompensa só pode ser resgatada uma vez por dia ou por semana e é somada aos créditos. Não conta para o nível nem para as outras tarefas. A Karea pode anular uma recompensa obtida com batota.',
          },
        ],
      },
      {
        title: '10. O apadrinhamento',
        blocks: [
          {
            type: 'list',
            items: [
              'Cada mulher verificada tem um código e um link de convite, na página Convidar.',
              'O código só pode ser introduzido no momento da inscrição. Uma pessoa só tem uma madrinha e não pode apadrinhar-se a si própria.',
              'O apadrinhamento conta quando a nova inscrita (a afilhada) tiver o seu perfil verificado.',
              'Durante um período limitado, a madrinha recebe um bónus igual a uma percentagem dos ganhos da sua afilhada. Este bónus é pago pela Karea: não reduz os ganhos da afilhada. A duração e a percentagem são indicadas na página Convidar.',
              'Não há bónus se a madrinha estiver banida ou já não estiver verificada. Os bónus obtidos com batota (contas falsas, contas combinadas) são anulados.',
            ],
          },
        ],
      },
      {
        title: '11. Avaliações e selos',
        blocks: [
          {
            type: 'p',
            text: 'Depois de uma videochamada, o homem pode avaliar a mulher e atribuir-lhe selos. Uma avaliação, uma vez dada, não pode ser alterada. A mulher nunca vê quem a avaliou, e nada é mostrado antes de um número mínimo de avaliações. O selo «Escolhida pela Karea» é uma seleção da equipa: não é uma avaliação e não conta para a média.',
          },
        ],
      },
      {
        title: '12. Reembolsos',
        blocks: [
          {
            type: 'list',
            items: [
              'Os tokens já utilizados (chamadas, presentes) não são reembolsáveis.',
              'Os tokens comprados e não utilizados não são reembolsáveis, salvo se a lei do seu país o impuser.',
              'Em caso de erro técnico (pagamento debitado sem receber os tokens, pagamento em duplicado, tokens debitados devido a uma falha da Karea), escreva para {{email}} no prazo de 30 dias, com os detalhes. Após verificação, a Karea volta a creditar os tokens ou reembolsa o pagamento.',
              'Se for vítima de uma burla comprovada na Karea, a equipa pode decidir voltar a creditar a sua conta.',
              'Os tokens oferecidos pela Karea nunca são reembolsáveis nem trocáveis por dinheiro.',
            ],
          },
        ],
      },
      {
        title: '13. Denúncias',
        blocks: [
          {
            type: 'p',
            text: 'Pode denunciar uma pessoa durante uma chamada, logo a seguir a uma chamada ou a partir do perfil dessa pessoa, com o botão «Denunciar». A sua denúncia é confidencial: a pessoa não sabe quem a denunciou. A equipa da Karea analisa cada denúncia e pode ler a conversa em causa. Uma conversa denunciada é guardada até a denúncia ser tratada. As denúncias falsas feitas para prejudicar alguém são proibidas.',
          },
        ],
      },
      {
        title: '14. Suspensão e encerramento das contas',
        blocks: [
          {
            type: 'list',
            items: [
              'Se não respeitar estes termos, a Karea pode, conforme a gravidade: eliminar um conteúdo ou uma foto, retirar um selo, suspender a conta por um período limitado, ou bani-la definitivamente.',
              'Os casos graves (menor de idade, conteúdo sexual, burla, ameaças) podem levar a um banimento imediato e sem aviso.',
              'Um banimento também pode bloquear os dispositivos e o número de telefone utilizados, para impedir a criação de uma nova conta.',
              'Numa conta suspensa ou banida, é mostrado o motivo e, no caso de uma suspensão, a data em que termina. O titular da conta pode contestar escrevendo para {{email}}.',
              'Durante uma suspensão ou depois de um banimento, não é possível fazer levantamentos. Os tokens e créditos obtidos por fraude podem ser anulados.',
            ],
          },
        ],
      },
      {
        title: '15. Eliminação da sua conta',
        blocks: [
          {
            type: 'p',
            text: 'Pode pedir a eliminação da sua conta a qualquer momento, escrevendo para {{email}} a partir do endereço de e-mail da sua conta. A equipa elimina-a num prazo máximo de 30 dias. Levante os seus créditos antes: os tokens e créditos restantes perdem-se com a eliminação, que é definitiva.',
          },
        ],
      },
      {
        title: '16. Os seus conteúdos',
        blocks: [
          {
            type: 'p',
            text: 'As suas fotos e as suas mensagens continuam a pertencer-lhe. Autoriza a Karea a alojá-las e a mostrá-las na aplicação, gratuitamente, enquanto a sua conta existir. A Karea pode retirar qualquer conteúdo contrário a estes termos.',
          },
        ],
      },
      {
        title: '17. Responsabilidade',
        blocks: [
          {
            type: 'p',
            text: 'A Karea é fornecida tal como está, sem garantia de que o serviço esteja sempre disponível ou sem falhas. A Karea não garante a disponibilidade de uma pessoa nem a qualidade da ligação. A Karea não é responsável pelo que os membros dizem ou fazem entre si, nem pelo dinheiro enviado a um membro fora da aplicação. Na medida em que a lei o permita, a responsabilidade da Karea está limitada aos montantes que pagou à Karea durante os últimos três meses.',
          },
        ],
      },
      {
        title: '18. Propriedade intelectual',
        blocks: [{ type: 'p', text: 'O nome Karea, o seu logótipo, o seu design e o seu código pertencem a {{name}}.' }],
      },
      {
        title: '19. Alterações',
        blocks: [
          {
            type: 'p',
            text: 'A Karea pode alterar estes termos. A data de atualização figura no topo da página. Em caso de alteração importante, receberá um aviso na aplicação. Continuar a utilizar a Karea depois da alteração vale como aceitação.',
          },
        ],
      },
      {
        title: '20. Lei aplicável e contacto',
        blocks: [
          {
            type: 'p',
            text: 'Estes termos regem-se pela lei do Estado do Novo México (Estados Unidos), sem lhe retirar as proteções obrigatórias da lei do seu país de residência. Em caso de problema, escreva primeiro para {{email}}: procuraremos uma solução consigo.',
          },
        ],
      },
    ],
  },

  privacy: {
    title: 'Política de privacidade',
    summary: 'Que dados a Karea recolhe, porquê, com que serviços são partilhados e durante quanto tempo são guardados.',
    intro:
      'Esta política explica que dados a Karea recolhe, porquê, com quem são partilhados e durante quanto tempo são guardados. Aplica-se a todos os membros, em todos os países, incluindo na União Europeia (RGPD).',
    articles: [
      {
        title: '1. Quem é responsável pelos seus dados',
        blocks: [
          {
            type: 'p',
            text: '{{name}}, empresa registada nos Estados Unidos, editora da Karea. Para qualquer questão sobre os seus dados: {{email}}.',
          },
          {
            type: 'p',
            text: 'Atendimento (ajuda, questão sobre uma compra, um levantamento ou a sua conta): pelo WhatsApp, para o {{supportWhatsapp}}, ou com o botão «Atendimento» da aplicação. Para exercer os seus direitos sobre os seus dados (artigo 11), escreva para {{email}}.',
          },
        ],
      },
      {
        title: '2. Os dados recolhidos',
        blocks: [
          {
            type: 'list',
            items: [
              'Conta: endereço de e-mail, senha (guardada de forma encriptada, nunca legível pela equipa) ou informações da sua conta Google (nome, endereço de e-mail), género, país (sugerido a partir do país da sua ligação, sem guardar o seu endereço IP; pode alterá-lo), data de nascimento se a indicar, data em que aceitou estes textos.',
              'Perfil: nome próprio, fotos e as informações que acrescentar ao seu perfil.',
              'Selfie de verificação (mulheres): a selfie tirada ao vivo e o resultado da sua análise automática (número de rostos, semelhança com a foto principal do perfil, género estimado). Para as que recebem o bónus de boas-vindas: a impressão facial, guardada numa lista privada na Face++. Detalhes nos artigos 6 e 7.',
              'Mensagens: as mensagens escritas, incluindo as enviadas durante uma chamada, os presentes e as traduções das mensagens.',
              'Chamadas: quem ligou a quem, quando, durante quanto tempo e a que preço. A imagem e o som das chamadas nunca são gravados.',
              'Atividade: tokens, créditos, presentes, nível, tarefas, apadrinhamento, avaliações dadas ou recebidas, visitas a perfis, estado online, último acesso e, para as mulheres, tempo passado online.',
              'Levantamentos (mulheres): meio escolhido, país, rede, nome completo, número de telefone ou identificador da conta de pagamento.',
              'Compras de tokens (homens): pack, preço, moeda, data e estado do pagamento, número da transação SasPay e rede utilizada. O número de telefone ou de cartão introduzido na página de pagamento é tratado pela SasPay: a Karea não o guarda. Detalhes no artigo 8.',
              'Segurança: identificador do dispositivo, tipo de navegador e de dispositivo, denúncias e sanções, número de telefone se estiver associado à conta.',
            ],
          },
          {
            type: 'p',
            text: 'A Karea nunca guarda nenhum número de cartão bancário.',
          },
        ],
      },
      {
        title: '3. Porque os utilizamos',
        blocks: [
          {
            type: 'list',
            items: [
              'Fazer funcionar a Karea: conta, galeria, chamadas, mensagens, presentes, níveis, tarefas, apadrinhamento.',
              'Verificar os perfis das mulheres e combater os perfis falsos (artigo 6).',
              'Dar o bónus de boas-vindas uma única vez por pessoa: o rosto, o dispositivo e o número de levantamento são comparados com os das contas que já o receberam (artigo 7).',
              'Cobrar as compras de tokens (artigo 8), debitar os tokens, calcular os créditos e pagar os levantamentos.',
              'Garantir a segurança: moderação, denúncias, sanções, luta contra a fraude e contra o regresso das contas banidas.',
              'Traduzir as mensagens para o idioma da aplicação.',
              'Responder aos seus pedidos e cumprir as nossas obrigações legais.',
            ],
          },
          {
            type: 'p',
            text: 'Bases jurídicas (RGPD): a execução do contrato (o serviço que pede), o nosso interesse legítimo (segurança, luta contra a fraude), as nossas obrigações legais e, para a análise da selfie de verificação, o seu consentimento, que dá ao enviar a selfie.',
          },
        ],
      },
      {
        title: '4. O que os outros membros veem',
        blocks: [
          {
            type: 'p',
            text: 'O seu nome próprio, as suas fotos, a sua idade se estiver indicada, o seu país, o seu estado (online, offline, em chamada) e os seus selos. Para as mulheres: o seu preço por minuto e, a partir de um número mínimo de avaliações, a sua avaliação média e os seus selos mais frequentes. Quando abre o perfil de um membro, esse membro pode ver que o visitou. As avaliações são anónimas: uma mulher nunca vê quem a avaliou.',
          },
        ],
      },
      {
        title: '5. Os serviços que tratam os seus dados',
        blocks: [
          {
            type: 'p',
            text: 'A Karea nunca vende os seus dados e não mostra publicidade. Os dados são partilhados apenas com os serviços necessários ao funcionamento da Karea:',
          },
          {
            type: 'table',
            headers: ['Serviço', 'Função'],
            rows: [
              ['Supabase', 'Alojamento da base de dados, das contas, das fotos, das selfies e das mensagens'],
              ['Vercel', 'Alojamento do site e da aplicação'],
              ['Face++ (Megvii)', 'Verificação da selfie das mulheres (artigo 6) e lista privada do bónus de boas-vindas (artigo 7)'],
              ['SasPay', 'Página de pagamento das compras de tokens, por dinheiro móvel ou cartão (artigo 8): recebe o seu endereço de e-mail, o seu nome próprio, o pack escolhido e o seu preço'],
              ['Agora', 'Transmissão em direto da imagem e do som das videochamadas (sem gravação)'],
              ['DeepL', 'Tradução automática das mensagens recebidas para o idioma da aplicação'],
              ['Google', 'Início de sessão com uma conta Google, se o escolher'],
              ['flagcdn.com', 'Apresentação das imagens de bandeiras (recebe apenas o endereço IP do seu dispositivo)'],
            ],
          },
          {
            type: 'p',
            text: 'Se contactar o atendimento pelo WhatsApp, as suas conversas passam também pelo WhatsApp (Meta). Estes serviços podem tratar os seus dados fora do seu país, nomeadamente nos Estados Unidos e, no caso da Face++, na China e no Canadá (segundo a sua política de privacidade). Também podemos transmitir dados às autoridades quando a lei o exigir.',
          },
        ],
      },
      {
        title: '6. Verificação do rosto (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'Para combater os perfis falsos, cada mulher verifica o seu perfil com uma selfie tirada ao vivo na aplicação. Esta selfie é analisada automaticamente pela Face++, um serviço da empresa Megvii. A análise serve apenas para verificar que a pessoa é real: um único rosto na selfie, o mesmo da foto principal do perfil, e uma mulher.',
          },
          {
            type: 'list',
            items: [
              'Enviado à Face++: a selfie e a foto principal do perfil, pelos servidores da Karea. Nenhuma outra informação é enviada: nem nome, nem endereço de e-mail, nem número de telefone.',
              'Devolvido pela Face++: o número de rostos, o género estimado e o grau de semelhança entre os dois rostos. A Karea decide com base nestes resultados; se não bastarem, a equipa da Karea olha para a selfie e decide.',
              'Guardado pela Karea: a selfie, num espaço privado, até ser substituída por uma nova selfie ou até à eliminação da conta; os resultados da análise, enquanto a conta existir. A selfie nunca é mostrada aos outros membros.',
              'Guardado pela Face++: segundo a sua política de privacidade, a Face++ apaga ou torna anónimas as fotos recebidas o mais depressa possível após a análise.',
            ],
          },
          {
            type: 'p',
            text: 'A Karea não utiliza esta selfie nem estes resultados para mais nada além desta verificação e, para as mulheres que recebem o bónus de boas-vindas, do controlo descrito no artigo 7: nem publicidade, nem definição de perfis, nem revenda. No entanto, as condições da Face++ permitem-lhe utilizar os dados recebidos para a sua investigação interna, a fim de melhorar os seus algoritmos.',
          },
        ],
      },
      {
        title: '7. Bónus de boas-vindas (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'O bónus de boas-vindas é dado uma única vez por pessoa. Para isso, a Karea guarda na Face++ uma lista privada dos rostos das mulheres que o receberam. Esta lista serve unicamente para evitar que a mesma pessoa receba o bónus duas vezes, por exemplo com uma segunda conta. Nenhum membro tem acesso a ela.',
          },
          {
            type: 'list',
            items: [
              'Quando a selfie de uma mulher é validada, é enviada à Face++ e comparada com os rostos desta lista.',
              'Se o seu rosto não se parecer com nenhum outro, a impressão facial é adicionada à lista, associada apenas ao identificador da sua conta Karea (nem nome, nem endereço de e-mail, nem número de telefone). O bónus é então pago.',
              'Se o seu rosto se parecer com o de outra conta da lista, o bónus é bloqueado e o seu rosto não é adicionado. A equipa da Karea pode verificar e decidir.',
              'A Karea compara também o dispositivo utilizado e, no momento de um levantamento, o número de Mobile Money com os das contas que já receberam o bónus.',
              'A impressão facial fica na lista, mesmo após a eliminação da conta: caso contrário, a mesma pessoa poderia receber o bónus uma segunda vez com uma conta nova. A Karea não a utiliza para mais nada.',
            ],
          },
        ],
      },
      {
        title: '8. Pagamentos (SasPay)',
        blocks: [
          {
            type: 'p',
            text: 'As compras de tokens são pagas na página de pagamento da SasPay, por dinheiro móvel ou por cartão bancário. O número de telefone ou de cartão que aí introduz é tratado pela SasPay, nunca pela Karea: a Karea nunca vê nem guarda os números de cartão.',
          },
          {
            type: 'list',
            items: [
              'Enviado pela Karea à SasPay: o seu endereço de e-mail, o seu nome próprio, o número de tokens, o preço, a moeda e uma referência do pagamento.',
              'Guardado pela Karea: o pack, o preço, a moeda, a data e o estado do pagamento, o número da transação SasPay e a rede utilizada. Estas informações são guardadas mesmo após a eliminação da conta, para cumprir as nossas obrigações legais e contabilísticas.',
              'A SasPay trata os seus dados de pagamento segundo a sua própria política de privacidade.',
            ],
          },
        ],
      },
      {
        title: '9. Durante quanto tempo os guardamos',
        blocks: [
          {
            type: 'list',
            items: [
              'Mensagens (incluindo as enviadas durante uma chamada e as suas traduções): eliminadas automaticamente após {{messageDays}}. Exceção: uma conversa denunciada é guardada até a denúncia ser tratada.',
              'Videochamadas: nunca gravadas.',
              'Selfie de verificação: guardada até ser substituída por uma nova selfie ou até à eliminação da conta.',
              'Impressão facial para o bónus de boas-vindas: guardada na lista privada da Face++, mesmo após a eliminação da conta, apenas para que a mesma pessoa não receba este bónus duas vezes.',
              'Perfil, fotos, histórico de chamadas, tokens, créditos e avaliações: guardados enquanto a conta existir.',
              'Após a eliminação da conta, os seus dados são apagados. Ficam apenas, para cumprir as nossas obrigações legais e combater a fraude: as compras e os levantamentos efetuados, as denúncias que fez, os identificadores bloqueados aquando de um banimento, a impressão facial guardada para o bónus de boas-vindas e o registo das ações da equipa (guardado durante 5 anos).',
            ],
          },
        ],
      },
      {
        title: '10. Segurança e acesso',
        blocks: [
          {
            type: 'p',
            text: 'As comunicações com a Karea são encriptadas (HTTPS). As selfies de verificação são armazenadas num espaço privado. Só a equipa da Karea tem acesso aos dados dos membros, quando é necessário: verificação, denúncia, levantamento ou pedido de ajuda. No caso de uma denúncia, pode ler a conversa em causa.',
          },
        ],
      },
      {
        title: '11. Os seus direitos',
        blocks: [
          {
            type: 'p',
            text: 'Pode pedir para consultar os seus dados, corrigi-los, apagá-los ou receber uma cópia deles, e opor-se a determinados tratamentos, escrevendo para {{email}}. Respondemos no prazo de 30 dias. Se viver na União Europeia, também pode dirigir-se à autoridade de proteção de dados do seu país.',
          },
        ],
      },
      {
        title: '12. Eliminação da conta a pedido',
        blocks: [
          {
            type: 'p',
            text: 'Escreva para {{email}} a partir do endereço de e-mail da sua conta para pedir a sua eliminação. A eliminação é feita num prazo máximo de 30 dias. Os seus dados são então apagados, exceto os indicados no artigo 9. Lembre-se de levantar os seus créditos antes: os tokens e créditos restantes perdem-se.',
          },
        ],
      },
      {
        title: '13. Cookies e armazenamento no seu dispositivo',
        blocks: [
          {
            type: 'p',
            text: 'A Karea utiliza apenas o que é necessário ao seu funcionamento: a sessão de acesso à conta, o idioma escolhido, um identificador do dispositivo (segurança e aplicação dos banimentos, guardado até 400 dias), o tema de cores e, durante a inscrição, o género escolhido, o código de convite e a aceitação destes textos. A Karea não utiliza cookies publicitários nem ferramentas de medição de audiência.',
          },
        ],
      },
      {
        title: '14. Menores',
        blocks: [
          {
            type: 'p',
            text: 'A Karea é proibida a menores de 18 anos. Se soubermos que uma conta pertence a uma pessoa menor de idade, encerramo-la e eliminamos os seus dados.',
          },
        ],
      },
      {
        title: '15. Alterações',
        blocks: [
          {
            type: 'p',
            text: 'Podemos alterar esta política. A data de atualização figura no topo da página. Em caso de alteração importante, receberá um aviso na aplicação.',
          },
        ],
      },
    ],
  },

  safety: {
    title: 'Segurança',
    summary: 'Verificação dos perfis, moderação das fotos, botão Denunciar e conselhos de prudência.',
    intro:
      'A Karea quer que todos possam conversar com confiança. Eis o que fazemos pela sua segurança e o que pode fazer para se proteger.',
    articles: [
      {
        title: 'Perfis verificados',
        blocks: [
          {
            type: 'p',
            text: 'Cada mulher deve submeter o seu perfil a verificação antes de aparecer na galeria e de receber chamadas. Tira uma selfie ao vivo, comparada automaticamente com a sua foto de perfil; em caso de dúvida, a equipa da Karea analisa-a. O selo «verificado» mostra que a pessoa se parece com a sua foto. Se ela mudar de foto de perfil, o selo desaparece até uma nova verificação.',
          },
          {
            type: 'p',
            text: 'Atenção: o selo não garante as intenções de uma pessoa. Seja prudente com todas as pessoas.',
          },
        ],
      },
      {
        title: 'Fotos controladas',
        blocks: [
          {
            type: 'list',
            items: [
              'As fotos devem mostrar a sua própria pessoa, de forma adequada: sem nudez, sem lingerie, sem conteúdo sexual.',
              'A equipa da Karea controla as fotos publicadas e elimina as que não respeitam as regras.',
              'Publicar fotos proibidas, ou fotos de outra pessoa, pode levar à suspensão ou ao encerramento da conta.',
            ],
          },
        ],
      },
      {
        title: 'O botão Denunciar',
        blocks: [
          {
            type: 'p',
            text: 'Se alguém lhe causar mal-estar, lhe dirigir insultos, lhe mostrar nudez, lhe pedir dinheiro, parecer menor de idade ou utilizar um perfil falso, denuncie essa pessoa:',
          },
          {
            type: 'list',
            items: [
              'durante uma chamada, com o botão «Denunciar» do ecrã de chamada;',
              'logo a seguir a uma chamada, na janela que aparece;',
              'a qualquer momento, a partir do perfil dessa pessoa.',
            ],
          },
          {
            type: 'p',
            text: 'Escolha o motivo e descreva o que aconteceu. A sua denúncia é confidencial: a pessoa não fica a saber que a denúncia é sua. A equipa da Karea analisa cada denúncia e pode suspender ou banir a conta. A conversa denunciada é guardada até a denúncia ser tratada. Se estiver em perigo, contacte primeiro a polícia do seu país.',
          },
        ],
      },
      {
        title: 'Conselhos de prudência',
        blocks: [
          {
            type: 'list',
            items: [
              'Nunca envie dinheiro a um membro: nem por Mobile Money, nem por transferência, nem em criptomoedas, nem em cartões de oferta, seja qual for a história (doença, bilhete de viagem, visto, encomenda retida, investimento).',
              'Não partilhe as suas informações pessoais: morada, local de trabalho, número de telefone, redes sociais, dados bancários, documento de identificação, códigos recebidos por SMS.',
              'Fique na Karea para as suas chamadas e as suas mensagens. Desconfie de quem quer continuar depressa noutro sítio.',
              'Desconfie das declarações de amor muito rápidas e das histórias urgentes: são técnicas de burla comuns.',
              'Não faça nada em frente à câmara de que se possa arrepender: gravar uma chamada é proibido, mas uma pessoa desonesta poderia fazê-lo.',
              'Em caso de chantagem, não pague, guarde as provas, denuncie a pessoa e contacte a polícia.',
              'A Karea nunca lhe pedirá a sua senha, nem dinheiro fora da aplicação.',
            ],
          },
        ],
      },
      {
        title: 'Contacte-nos',
        blocks: [
          {
            type: 'p',
            text: 'Para qualquer questão de segurança, escreva para {{email}}. Também pode contactar o atendimento a partir do seu Perfil.',
          },
        ],
      },
    ],
  },

  charter: {
    title: 'Carta das criadoras',
    summary: 'As regras das mulheres que recebem chamadas: o que ganham, o que é proibido e as sanções. É a primeira parte dos Termos de uso.',
    date: '23 de dezembro de 2026',
    intro: 'Esta carta destina-se às mulheres que recebem chamadas na Karea (as « criadoras »). É a primeira parte dos Termos de uso: os termos gerais (segunda parte) também se aplicam.',
    articles: [
      {
        title: '1. O que ganha',
        blocks: [
          {
            type: 'p',
            text: 'Ganha créditos com cada chamada e cada presente que recebe. A sua parte dos tokens pagos pelo homem:',
          },
          {
            type: 'list',
            items: [
              'chamada com um homem que a escolheu: {{callShare}} dos tokens da chamada;',
              'chamada ao acaso (modo Aleatório): {{hasardShare}} dos tokens da chamada;',
              'presente: {{giftShare}} do valor do presente.',
            ],
          },
          {
            type: 'p',
            text: 'Estas partes podem mudar: esta página mostra sempre as que estão em vigor. O seu preço por minuto é escolhido por si entre os que o seu nível desbloqueia (página Configurações do chat). As tarefas e o apadrinhamento podem dar-lhe créditos adicionais.',
          },
        ],
      },
      {
        title: '2. Levantar os seus ganhos',
        blocks: [
          {
            type: 'list',
            items: [
              'Os seus créditos somam-se ao seu saldo, visível na página Créditos com o seu valor no momento do levantamento.',
              'Levantamento mínimo: {{withdrawalMin}}.',
              'Os levantamentos são feitos para os meios propostos na aplicação (por exemplo Mobile Money). A equipa da Karea verifica cada pedido antes de pagar.',
              'Os créditos obtidos com batota (contas falsas, chamadas falsas, chamadas combinadas) são anulados.',
              'Não é funcionária da Karea: é responsável por declarar os seus rendimentos se a lei do seu país o exigir.',
            ],
          },
        ],
      },
      {
        title: '3. O bónus de boas-vindas',
        blocks: [
          {
            type: 'p',
            text: 'Depois da verificação do seu rosto, pode receber um bónus de boas-vindas em créditos, enquanto houver vagas. O seu montante é-lhe indicado quando é pago.',
          },
          {
            type: 'list',
            items: [
              'Um só bónus por pessoa: o seu rosto é comparado com os das mulheres que já o receberam (Política de privacidade, artigo 7).',
              'Não é pago, ou pode ser anulado, se o mesmo dispositivo ou o mesmo número de levantamento já tiver sido usado por outra conta que o recebeu.',
              'É levantado como os seus outros ganhos, a partir do levantamento mínimo.',
            ],
          },
        ],
      },
      {
        title: '4. O que é proibido',
        blocks: [
          {
            type: 'p',
            text: 'Na Karea, é estritamente proibido:',
          },
          {
            type: 'list',
            items: [
              'mostrar nudez ou conteúdo sexual durante as chamadas (e também nas fotos e nas mensagens);',
              'dar ou pedir um número de telefone, uma rede social ou outro meio de contacto, ou propor um encontro fora da Karea;',
              'criar um perfil falso ou usar as fotos de outra pessoa;',
              'inscrever-se antes dos 18 anos, ou fazer aparecer uma pessoa com menos de 18 anos numa chamada, mesmo em segundo plano;',
              'pedir dinheiro ou presentes fora da Karea (Mobile Money, transferência, recarga, cartão-presente…);',
              'gravar, filmar ou capturar uma chamada (captura de ecrã, outro telemóvel…), ou divulgá-la;',
              'insultar, ameaçar ou assediar uma pessoa;',
              'mostrar, propor ou incentivar drogas, armas ou violência;',
              'ter várias contas.',
            ],
          },
          {
            type: 'p',
            text: 'Estas regras também se aplicam durante as chamadas que não são gravadas. As regras de conduta dos termos gerais (segunda parte dos Termos de uso, artigo 5) também se aplicam.',
          },
        ],
      },
      {
        title: '5. As sanções',
        blocks: [
          {
            type: 'p',
            text: 'Se não respeitar esta carta, a equipa da Karea pode, conforme a gravidade:',
          },
          {
            type: 'list',
            items: [
              'enviar-lhe um aviso que explica a regra não respeitada;',
              'suspender a sua conta por um período limitado: durante a suspensão, não pode receber chamadas nem levantar os seus créditos;',
              'banir a sua conta definitivamente.',
            ],
          },
          {
            type: 'p',
            text: 'As faltas graves (pessoa com menos de 18 anos, nudez ou conteúdo sexual, pedido de dinheiro ou burla, ameaças, drogas, armas ou violência) podem levar a um banimento imediato, sem aviso, com perda dos ganhos: os créditos não levantados são anulados e não são pagos.',
          },
          {
            type: 'list',
            items: [
              'Um banimento também pode bloquear os seus dispositivos e o seu número de telefone, para impedir a criação de uma nova conta.',
              'Vê o motivo da sanção e, no caso de uma suspensão, a sua data de fim. Pode contestá-la escrevendo para {{email}}.',
            ],
          },
        ],
      },
      {
        title: '6. Aceitar a carta',
        blocks: [
          {
            type: 'list',
            items: [
              'Aceita esta carta juntamente com os Termos de uso, assinalando na inscrição a caixa « Aceito os Termos de uso e a Carta das criadoras ».',
              'Se já estava inscrita, tinha aceitado os Termos de uso: esta carta passa a fazer parte deles e aplica-se a si, como qualquer alteração dos termos (segunda parte, artigo 19). A aplicação informa-a uma vez; não tem de fazer nada e as suas chamadas continuam normalmente.',
              'A Karea guarda a data e a versão da carta que aceitou. Se ela mudar, a aplicação informa-a.',
            ],
          },
        ],
      },
    ],
  },
}

export default pt
