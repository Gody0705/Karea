/**
 * Textes légaux en espagnol : traduction de fr.ts (la version française fait foi).
 * Même structure que fr.ts. {{name}}, {{email}}, {{date}} et {{messageDays}} sont remplacés à l’affichage.
 */
import type { LegalContent } from './types'

const es: LegalContent = {
  ui: {
    back: 'Volver',
    lastUpdated: 'Última actualización: {{date}}',
    date: '23 de diciembre de 2026',
    publisher: 'Editor: {{name}}, empresa registrada en Estados Unidos. Contacto: {{email}}. Sitio: livekarea.app',
    hubTitle: 'Información legal',
    otherPages: 'Lee también',
    translationNote: 'Esto es una traducción. En caso de diferencia, prevalece la versión francesa.',
    days: { one: '{{n}} día', many: '{{n}} días', other: '{{n}} días' },
    messageDaysUnknown: 'un breve plazo fijado por Karea',
    supportWhatsappUnknown: 'número indicado en la aplicación',
    credits: { one: '{{n}} crédito', many: '{{n}} créditos', other: '{{n}} créditos' },
    withdrawalMinNone: 'ninguno',
    withdrawalMinUnknown: 'el importe indicado en la página Créditos',
    shareUnknown: 'la parte indicada en la aplicación',
    termsCharterPart: 'Primera parte: Carta de las creadoras',
    termsGeneralPart: 'Segunda parte: Condiciones generales',
  },

  terms: {
    title: 'Condiciones de uso',
    summary: 'Las normas de Karea: Carta de las creadoras, edad mínima, conducta, tokens, créditos, niveles, tareas, apadrinamiento, reembolsos y sanciones.',
    intro:
      'Al crear una cuenta o usar Karea, aceptas estas condiciones. Léelas con atención. Si no estás de acuerdo, no uses Karea. Tienen dos partes: la Carta de las creadoras (primera parte), para las mujeres que reciben llamadas, y las condiciones generales (segunda parte), para todos los miembros.',
    articles: [
      {
        title: '1. El servicio',
        blocks: [
          {
            type: 'p',
            text: 'Karea es una aplicación de citas y de conversación entre adultos, centrada en la videollamada. La edita {{name}}. Permite ver una galería de perfiles, hacer videollamadas (eligiendo a una persona o al azar), intercambiar mensajes y hacer regalos virtuales. Las mujeres con perfil verificado pueden ganar créditos y retirarlos.',
          },
        ],
      },
      {
        title: '2. Solo para mayores de 18 años',
        blocks: [
          {
            type: 'p',
            text: 'Karea está reservada estrictamente a personas de 18 años o más. Al registrarte, lo confirmas marcando la casilla « Acepto las Condiciones de uso y la Carta de las creadoras ». Karea puede pedirte una prueba de edad en cualquier momento. La cuenta de una persona menor de edad se cierra definitivamente. Comprueba también que el uso de Karea está permitido en tu país.',
          },
        ],
      },
      {
        title: '3. Tu cuenta',
        blocks: [
          {
            type: 'list',
            items: [
              'Te registras con una dirección de correo electrónico y una contraseña, o con tu cuenta de Google.',
              'Una sola cuenta por persona. Eres responsable de lo que se hace con tu cuenta: mantén tu contraseña en secreto.',
              'El género elegido al registrarte es definitivo, porque determina el funcionamiento de Karea. Indicar un género falso es un fraude.',
              'Tu nombre y tus fotos deben ser tuyos y exactos. Las fotos deben mostrarte a ti.',
            ],
          },
        ],
      },
      {
        title: '4. Verificación de los perfiles de las mujeres',
        blocks: [
          {
            type: 'p',
            text: 'Para aparecer en la galería, recibir llamadas y ganar créditos, una mujer debe verificar su perfil. Se hace un selfie en directo con la cámara. Este selfie se compara automáticamente con su foto de perfil; en caso de duda, el equipo de Karea lo revisa. Si la verificación tiene éxito, aparece una insignia «verificado» en su perfil. Cambiar la foto de perfil retira la insignia hasta una nueva verificación. La insignia solo confirma que la persona se parece a su foto: no garantiza sus intenciones.',
          },
        ],
      },
      {
        title: '5. Normas de conducta',
        blocks: [
          { type: 'p', text: 'En Karea está estrictamente prohibido:' },
          {
            type: 'list',
            items: [
              'mostrar desnudez, en las fotos, los mensajes o las llamadas;',
              'publicar, mostrar o pedir contenido sexual, u ofrecer servicios sexuales;',
              'ofrecer o buscar un servicio de acompañantes o de prostitución;',
              'estafar: pedir dinero, hacer chantaje, prometer una ganancia o una inversión, inventar una urgencia;',
              'acosar: insultar, amenazar, humillar, hacer comentarios de odio, insistir después de un rechazo;',
              'hacer participar a una persona menor de 18 años, incluso en segundo plano;',
              'grabar, filmar o capturar una llamada o una conversación, y difundirlas;',
              'crear un perfil falso, usar las fotos de otra persona o hacerse pasar por alguien;',
              'hacer publicidad, enviar spam o atraer a los miembros hacia otros servicios de pago;',
              'hacer trampa para obtener tokens, créditos, recompensas de tareas o bonos de apadrinamiento (cuentas falsas, llamadas falsas, llamadas amañadas…);',
              'eludir una sanción, por ejemplo creando una cuenta nueva.',
            ],
          },
          {
            type: 'p',
            text: 'Estas normas también se aplican durante las videollamadas, aunque no se graben.',
          },
        ],
      },
      {
        title: '6. Los tokens',
        blocks: [
          {
            type: 'p',
            text: 'Los tokens son la moneda virtual de Karea. Sirven para pagar las videollamadas y los regalos. Pueden comprarse por paquetes, a los precios y con los medios de pago que muestra la aplicación en el momento de la compra, o ser regalados por Karea (bonos, gestos del equipo). Karea nunca guarda números de tarjeta bancaria.',
          },
          {
            type: 'list',
            items: [
              'Llamada con una persona elegida: el precio por minuto se muestra en su perfil antes de la llamada. Se fija al inicio de la llamada.',
              'Llamada al azar (Azar): el precio se muestra en la página Azar. Lo paga el hombre, sea quien sea la persona que inicia la llamada.',
              'Los tokens se descuentan durante la llamada. La llamada se detiene cuando el saldo ya no es suficiente.',
              'Regalos: los hombres pueden hacer regalos a las mujeres, en los mensajes o durante una llamada. Un regalo enviado es definitivo.',
            ],
          },
          {
            type: 'p',
            text: 'Los tokens no tienen ningún valor fuera de Karea. No pueden revenderse, ni transferirse a otra persona, ni cambiarse por dinero.',
          },
        ],
      },
      {
        title: '7. Los créditos de las mujeres y los retiros',
        blocks: [
          {
            type: 'p',
            text: 'Una mujer verificada recibe créditos cuando la llaman y cuando le hacen regalos. La parte que recibe y el valor de los créditos en el momento del retiro se muestran en la aplicación.',
          },
          {
            type: 'list',
            items: [
              'Los retiros se hacen a los métodos que ofrece la aplicación (por ejemplo Mobile Money). Puede aplicarse un importe mínimo.',
              'Los créditos solicitados se descuentan del saldo en cuanto se hace la solicitud. El equipo de Karea revisa la solicitud y luego hace el pago.',
              'Si se rechaza una solicitud, se devuelven los créditos.',
              'Karea puede bloquear o rechazar un retiro en caso de sospecha de fraude, y anular los créditos obtenidos con trampas.',
              'Las mujeres no son empleadas de Karea. Cada una es responsable de declarar sus ingresos si la ley de su país lo exige.',
            ],
          },
        ],
      },
      {
        title: '8. Los niveles',
        blocks: [
          {
            type: 'list',
            items: [
              'El nivel de una mujer se calcula automáticamente según los créditos ganados durante la semana en curso o la semana anterior (de lunes a domingo, hora de Kinsasa).',
              'Cada nivel desbloquea un precio máximo por minuto. Ella misma elige su precio entre los de los niveles que ha alcanzado y puede cambiarlo cuando quiera.',
              'El nivel no puede bajar más de un nivel por semana.',
              'Karea puede, de forma excepcional, garantizar un nivel mínimo a una mujer durante un periodo limitado.',
              'Los niveles, los créditos necesarios y los precios se muestran en la página Nivel de la aplicación y pueden cambiar.',
            ],
          },
        ],
      },
      {
        title: '9. Las tareas',
        blocks: [
          {
            type: 'p',
            text: 'Las mujeres verificadas pueden completar tareas diarias o semanales (tiempo en línea, llamadas, respuestas a mensajes, créditos de la semana). Los objetivos y las recompensas se muestran en la página Tareas. Una recompensa se reclama una sola vez por día o por semana y se suma a los créditos. No cuenta ni para el nivel ni para las demás tareas. Karea puede anular una recompensa obtenida con trampas.',
          },
        ],
      },
      {
        title: '10. El apadrinamiento',
        blocks: [
          {
            type: 'list',
            items: [
              'Cada mujer verificada tiene un código y un enlace de invitación, en la página Invitar.',
              'El código solo se puede introducir al registrarse. Una persona solo tiene una madrina y no puede apadrinarse a sí misma.',
              'El apadrinamiento cuenta cuando la nueva registrada (la ahijada) ha verificado su perfil.',
              'Durante un tiempo limitado, la madrina recibe un bono igual a un porcentaje de las ganancias de su ahijada. Este bono lo paga Karea: no reduce las ganancias de la ahijada. La duración y el porcentaje se muestran en la página Invitar.',
              'No hay bono si la madrina está expulsada o ya no está verificada. Los bonos obtenidos con trampas (cuentas falsas, cuentas amañadas) se anulan.',
            ],
          },
        ],
      },
      {
        title: '11. Valoraciones e insignias',
        blocks: [
          {
            type: 'p',
            text: 'Después de una videollamada, el hombre puede valorar a la mujer y darle insignias. Una valoración ya no se puede modificar. La mujer nunca ve quién la valoró, y no se muestra nada antes de un número mínimo de valoraciones. La insignia «Elegida por Karea» es una selección del equipo: no es una valoración y no cuenta en la media.',
          },
        ],
      },
      {
        title: '12. Reembolsos',
        blocks: [
          {
            type: 'list',
            items: [
              'Los tokens ya usados (llamadas, regalos) no son reembolsables.',
              'Los tokens comprados y no usados no son reembolsables, salvo si la ley de tu país lo exige.',
              'En caso de error técnico (pago cobrado sin recibir los tokens, pago doble, tokens descontados por una avería de Karea), escribe a {{email}} en un plazo de 30 días con los detalles. Tras comprobarlo, Karea vuelve a abonar los tokens o reembolsa el pago.',
              'Si eres víctima de una estafa demostrada en Karea, el equipo puede decidir reponerte el saldo.',
              'Los tokens regalados por Karea nunca son reembolsables ni se pueden cambiar por dinero.',
            ],
          },
        ],
      },
      {
        title: '13. Denuncias',
        blocks: [
          {
            type: 'p',
            text: 'Puedes denunciar a una persona durante una llamada, justo después de una llamada o desde su perfil, con el botón «Denunciar». Tu denuncia es confidencial: la persona no sabe quién la denunció. El equipo de Karea revisa cada denuncia y puede leer la conversación afectada. Una conversación denunciada se guarda hasta que se resuelve la denuncia. Están prohibidas las denuncias falsas hechas para perjudicar.',
          },
        ],
      },
      {
        title: '14. Suspensión y cierre de cuentas',
        blocks: [
          {
            type: 'list',
            items: [
              'Si no respetas estas condiciones, Karea puede, según la gravedad: eliminar un contenido o una foto, retirar una insignia, suspender la cuenta durante un tiempo limitado o expulsarla definitivamente.',
              'Los hechos graves (menor de edad, contenido sexual, estafa, amenazas) pueden dar lugar a una expulsión inmediata y sin advertencia.',
              'Una expulsión también puede bloquear los dispositivos y el número de teléfono utilizados, para impedir la creación de una cuenta nueva.',
              'Quien tiene una cuenta suspendida o expulsada ve el motivo y, en caso de suspensión, su fecha de fin. Puede impugnar la decisión escribiendo a {{email}}.',
              'Durante una suspensión o después de una expulsión, no se pueden hacer retiros. Los tokens y créditos obtenidos con fraude pueden anularse.',
            ],
          },
        ],
      },
      {
        title: '15. Eliminación de tu cuenta',
        blocks: [
          {
            type: 'p',
            text: 'Puedes pedir la eliminación de tu cuenta en cualquier momento escribiendo a {{email}} desde la dirección de correo electrónico de tu cuenta. El equipo la elimina en un plazo máximo de 30 días. Retira tus créditos antes: los tokens y créditos restantes se pierden con la eliminación, que es definitiva.',
          },
        ],
      },
      {
        title: '16. Tus contenidos',
        blocks: [
          {
            type: 'p',
            text: 'Tus fotos y tus mensajes siguen siendo de tu propiedad. Autorizas a Karea a alojarlos y mostrarlos en la aplicación, de forma gratuita, mientras exista tu cuenta. Karea puede retirar cualquier contenido contrario a estas condiciones.',
          },
        ],
      },
      {
        title: '17. Responsabilidad',
        blocks: [
          {
            type: 'p',
            text: 'Karea se ofrece tal cual, sin garantía de que el servicio esté siempre disponible o sin averías. Karea no garantiza ni la disponibilidad de una persona ni la calidad de la conexión. Karea no es responsable de lo que los miembros se dicen o hacen entre ellos, ni del dinero enviado a un miembro fuera de la aplicación. Dentro de los límites que permite la ley, la responsabilidad de Karea se limita a las cantidades que hayas pagado a Karea durante los últimos tres meses.',
          },
        ],
      },
      {
        title: '18. Propiedad intelectual',
        blocks: [{ type: 'p', text: 'El nombre Karea, su logotipo, su diseño y su código pertenecen a {{name}}.' }],
      },
      {
        title: '19. Modificaciones',
        blocks: [
          {
            type: 'p',
            text: 'Karea puede modificar estas condiciones. La fecha de actualización figura en la parte superior de la página. Si hay un cambio importante, se te informará en la aplicación. Seguir usando Karea después de la modificación equivale a aceptarla.',
          },
        ],
      },
      {
        title: '20. Ley aplicable y contacto',
        blocks: [
          {
            type: 'p',
            text: 'Estas condiciones se rigen por la ley del Estado de Nuevo México (Estados Unidos), sin privarte de las protecciones obligatorias de la ley de tu país de residencia. Si tienes un problema, escribe primero a {{email}}: buscaremos una solución contigo.',
          },
        ],
      },
    ],
  },

  privacy: {
    title: 'Política de privacidad',
    summary: 'Qué datos recoge Karea, por qué, con qué servicios se comparten y cuánto tiempo se guardan.',
    intro:
      'Esta política explica qué datos recoge Karea, por qué, con quién se comparten y cuánto tiempo se guardan. Se aplica a todos los miembros, en todos los países, incluida la Unión Europea (RGPD).',
    articles: [
      {
        title: '1. Quién es responsable de tus datos',
        blocks: [
          {
            type: 'p',
            text: '{{name}}, empresa registrada en Estados Unidos, editora de Karea. Para cualquier pregunta sobre tus datos: {{email}}.',
          },
          {
            type: 'p',
            text: 'Atención al cliente (ayuda, preguntas sobre una compra, un retiro o tu cuenta): por WhatsApp al {{supportWhatsapp}}, o con el botón «Atención al cliente» de la aplicación. Para ejercer tus derechos sobre tus datos (artículo 11), escribe a {{email}}.',
          },
        ],
      },
      {
        title: '2. Los datos recogidos',
        blocks: [
          {
            type: 'list',
            items: [
              'Cuenta: dirección de correo electrónico, contraseña (guardada cifrada, nunca legible por el equipo) o información de tu cuenta de Google (nombre, dirección de correo electrónico), género, país (propuesto según el país de tu conexión, sin guardar tu dirección IP; puedes cambiarlo), fecha de nacimiento si la indicas, fecha en la que aceptaste estos textos.',
              'Perfil: nombre, fotos y la información que añades a tu perfil.',
              'Selfie de verificación (mujeres): el selfie tomado en directo y el resultado de su análisis automático (número de rostros, parecido con la foto principal del perfil, género estimado). Para las que reciben el bono de bienvenida: la huella de su rostro, guardada en una lista privada en Face++. Detalles en los artículos 6 y 7.',
              'Mensajes: los mensajes escritos, incluidos los enviados durante una llamada, los regalos y las traducciones de los mensajes.',
              'Llamadas: quién llamó a quién, cuándo, cuánto tiempo y a qué precio. La imagen y el sonido de las llamadas nunca se graban.',
              'Actividad: tokens, créditos, regalos, nivel, tareas, apadrinamiento, valoraciones dadas o recibidas, visitas a perfiles, estado en línea, última conexión y, en el caso de las mujeres, tiempo pasado en línea.',
              'Retiros (mujeres): método elegido, país, red, nombre completo, número de teléfono o identificador de la cuenta de pago.',
              'Compras de tokens (hombres): pack, precio, moneda, fecha y estado del pago, número de la transacción SasPay y red utilizada. El número de teléfono o de tarjeta introducido en la página de pago lo trata SasPay: Karea no lo conserva. Detalles en el artículo 8.',
              'Seguridad: identificador del dispositivo, tipo de navegador y de dispositivo, denuncias y sanciones, número de teléfono si está vinculado a la cuenta.',
            ],
          },
          {
            type: 'p',
            text: 'Karea nunca guarda números de tarjeta bancaria.',
          },
        ],
      },
      {
        title: '3. Para qué los usamos',
        blocks: [
          {
            type: 'list',
            items: [
              'Hacer funcionar Karea: cuenta, galería, llamadas, mensajes, regalos, niveles, tareas, apadrinamiento.',
              'Verificar los perfiles de las mujeres y luchar contra los perfiles falsos (artículo 6).',
              'Dar el bono de bienvenida una sola vez por persona: el rostro, el dispositivo y el número de retiro se comparan con los de las cuentas que ya lo recibieron (artículo 7).',
              'Cobrar las compras de tokens (artículo 8), descontar los tokens, calcular los créditos y pagar los retiros.',
              'Garantizar la seguridad: moderación, denuncias, sanciones, lucha contra el fraude y contra el regreso de las cuentas expulsadas.',
              'Traducir los mensajes al idioma de la aplicación.',
              'Responder a tus solicitudes y cumplir nuestras obligaciones legales.',
            ],
          },
          {
            type: 'p',
            text: 'Bases legales (RGPD): la ejecución del contrato (el servicio que pides), nuestro interés legítimo (seguridad, lucha contra el fraude), nuestras obligaciones legales y, para el análisis del selfie de verificación, tu consentimiento, que das al enviar el selfie.',
          },
        ],
      },
      {
        title: '4. Lo que ven los demás miembros',
        blocks: [
          {
            type: 'p',
            text: 'Tu nombre, tus fotos, tu edad si la indicas, tu país, tu estado (en línea, desconectado, en llamada) y tus insignias. En el caso de las mujeres: su precio por minuto y, a partir de un número mínimo de valoraciones, su valoración media y sus insignias más frecuentes. Cuando abres el perfil de un miembro, puede ver que lo visitaste. Las valoraciones son anónimas: una mujer nunca ve quién la valoró.',
          },
        ],
      },
      {
        title: '5. Los servicios que tratan tus datos',
        blocks: [
          {
            type: 'p',
            text: 'Karea nunca vende tus datos y no muestra publicidad. Solo se comparten con los servicios necesarios para el funcionamiento de Karea:',
          },
          {
            type: 'table',
            headers: ['Servicio', 'Función'],
            rows: [
              ['Supabase', 'Alojamiento de la base de datos, las cuentas, las fotos, los selfies y los mensajes'],
              ['Vercel', 'Alojamiento del sitio y de la aplicación'],
              ['Face++ (Megvii)', 'Verificación del selfie de las mujeres (artículo 6) y lista privada del bono de bienvenida (artículo 7)'],
              ['SasPay', 'Página de pago de las compras de tokens, con dinero móvil o tarjeta (artículo 8): recibe tu dirección de correo electrónico, tu nombre, el pack elegido y su precio'],
              ['Agora', 'Transmisión en directo de la imagen y el sonido de las videollamadas (sin grabación)'],
              ['DeepL', 'Traducción automática de los mensajes recibidos al idioma de la aplicación'],
              ['Google', 'Inicio de sesión con una cuenta de Google, si lo eliges'],
              ['flagcdn.com', 'Visualización de las imágenes de banderas (solo recibe la dirección IP de tu dispositivo)'],
            ],
          },
          {
            type: 'p',
            text: 'Si contactas con atención al cliente por WhatsApp, tus conversaciones también pasan por WhatsApp (Meta). Estos servicios pueden tratar tus datos fuera de tu país, en particular en Estados Unidos y, en el caso de Face++, en China y Canadá (según su política de privacidad). También podemos transmitir datos a las autoridades cuando la ley lo exige.',
          },
        ],
      },
      {
        title: '6. Verificación del rostro (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'Para luchar contra los perfiles falsos, cada mujer verifica su perfil con un selfie tomado en directo en la aplicación. Este selfie lo analiza automáticamente Face++, un servicio de la empresa Megvii. El análisis sirve solo para comprobar que la persona es real: un solo rostro en el selfie, el mismo que en la foto principal del perfil, y una mujer.',
          },
          {
            type: 'list',
            items: [
              'Enviado a Face++: el selfie y la foto principal del perfil, desde los servidores de Karea. No se envía ninguna otra información: ni nombre, ni correo electrónico, ni número de teléfono.',
              'Devuelto por Face++: el número de rostros, el género estimado y el grado de parecido entre los dos rostros. Karea decide a partir de estos resultados; si no bastan, el equipo de Karea mira el selfie y decide.',
              'Guardado por Karea: el selfie, en un espacio privado, hasta que un nuevo selfie lo sustituye o hasta la eliminación de la cuenta; los resultados del análisis, mientras exista la cuenta. El selfie nunca se muestra a los demás miembros.',
              'Guardado por Face++: según su política de privacidad, Face++ borra o anonimiza las fotos recibidas lo antes posible después del análisis.',
            ],
          },
          {
            type: 'p',
            text: 'Karea no usa este selfie ni estos resultados para nada más que esta verificación y, para las mujeres que reciben el bono de bienvenida, el control descrito en el artículo 7: ni publicidad, ni elaboración de perfiles, ni reventa. Sin embargo, las condiciones de Face++ le permiten usar los datos recibidos para su investigación interna, con el fin de mejorar sus algoritmos.',
          },
        ],
      },
      {
        title: '7. Bono de bienvenida (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'El bono de bienvenida se da una sola vez por persona. Para ello, Karea guarda en Face++ una lista privada de los rostros de las mujeres que lo recibieron. Esta lista sirve únicamente para evitar que una misma persona reciba el bono dos veces, por ejemplo con una segunda cuenta. Ningún miembro tiene acceso a ella.',
          },
          {
            type: 'list',
            items: [
              'Cuando se valida el selfie de una mujer, se envía a Face++ y se compara con los rostros de esta lista.',
              'Si su rostro no se parece a ningún otro, la huella de su rostro se añade a la lista, vinculada solo al identificador de su cuenta de Karea (ni nombre, ni correo electrónico, ni número de teléfono). Después se paga el bono.',
              'Si su rostro se parece al de otra cuenta de la lista, el bono se bloquea y su rostro no se añade. El equipo de Karea puede comprobarlo y decidir.',
              'Karea también compara el dispositivo utilizado y, en el momento de un retiro, el número de Mobile Money con los de las cuentas que ya recibieron el bono.',
              'La huella permanece en la lista, incluso después de la eliminación de la cuenta: si no, la misma persona podría recibir el bono una segunda vez con una cuenta nueva. Karea no la usa para nada más.',
            ],
          },
        ],
      },
      {
        title: '8. Pagos (SasPay)',
        blocks: [
          {
            type: 'p',
            text: 'Las compras de tokens se pagan en la página de pago de SasPay, con dinero móvil o con tarjeta bancaria. El número de teléfono o de tarjeta que introduces allí lo trata SasPay, nunca Karea: Karea nunca ve ni guarda los números de tarjeta.',
          },
          {
            type: 'list',
            items: [
              'Enviado por Karea a SasPay: tu dirección de correo electrónico, tu nombre, el número de tokens, el precio, la moneda y una referencia del pago.',
              'Guardado por Karea: el pack, el precio, la moneda, la fecha y el estado del pago, el número de la transacción SasPay y la red utilizada. Esta información se guarda incluso después de la eliminación de la cuenta, por nuestras obligaciones legales y contables.',
              'SasPay trata tus datos de pago según su propia política de privacidad.',
            ],
          },
        ],
      },
      {
        title: '9. Cuánto tiempo los guardamos',
        blocks: [
          {
            type: 'list',
            items: [
              'Mensajes (incluidos los enviados durante una llamada y sus traducciones): se eliminan automáticamente después de {{messageDays}}. Excepción: una conversación denunciada se guarda hasta que se resuelve la denuncia.',
              'Videollamadas: nunca se graban.',
              'Selfie de verificación: se guarda hasta que un nuevo selfie lo sustituye o hasta la eliminación de la cuenta.',
              'Huella del rostro para el bono de bienvenida: se guarda en la lista privada de Face++, incluso después de la eliminación de la cuenta, solo para que una misma persona no reciba este bono dos veces.',
              'Perfil, fotos, historial de llamadas, tokens, créditos y valoraciones: se guardan mientras exista la cuenta.',
              'Después de la eliminación de la cuenta, tus datos se borran. Solo se conservan, por nuestras obligaciones legales y la lucha contra el fraude: las compras y los retiros realizados, las denuncias que hiciste, los identificadores bloqueados en una expulsión, la huella del rostro guardada para el bono de bienvenida y el registro de las acciones del equipo (guardado 5 años).',
            ],
          },
        ],
      },
      {
        title: '10. Seguridad y acceso',
        blocks: [
          {
            type: 'p',
            text: 'Las comunicaciones con Karea están cifradas (HTTPS). Los selfies de verificación se almacenan en un espacio privado. Solo el equipo de Karea accede a los datos de los miembros, cuando es necesario: verificación, denuncia, retiro o solicitud de ayuda. En caso de denuncia, puede leer la conversación afectada.',
          },
        ],
      },
      {
        title: '11. Tus derechos',
        blocks: [
          {
            type: 'p',
            text: 'Puedes pedir consultar tus datos, corregirlos, eliminarlos o recibir una copia, y oponerte a ciertos tratamientos, escribiendo a {{email}}. Respondemos en un plazo de 30 días. Si vives en la Unión Europea, también puedes dirigirte a la autoridad de protección de datos de tu país.',
          },
        ],
      },
      {
        title: '12. Eliminación de la cuenta a petición',
        blocks: [
          {
            type: 'p',
            text: 'Escribe a {{email}} desde la dirección de correo electrónico de tu cuenta para pedir su eliminación. Se hace en un plazo máximo de 30 días. Tus datos se borran entonces, salvo los indicados en el artículo 9. Acuérdate de retirar tus créditos antes: los tokens y créditos restantes se pierden.',
          },
        ],
      },
      {
        title: '13. Cookies y almacenamiento en tu dispositivo',
        blocks: [
          {
            type: 'p',
            text: 'Karea solo usa lo necesario para su funcionamiento: la sesión iniciada, el idioma elegido, un identificador de dispositivo (seguridad y aplicación de las expulsiones, guardado hasta 400 días), el tema de colores y, durante el registro, el género elegido, el código de invitación y la aceptación de estos textos. Karea no usa ni cookies publicitarias ni herramientas de medición de audiencia.',
          },
        ],
      },
      {
        title: '14. Menores',
        blocks: [
          {
            type: 'p',
            text: 'Karea está prohibida a los menores de 18 años. Si nos enteramos de que una cuenta pertenece a una persona menor de edad, la cerramos y eliminamos sus datos.',
          },
        ],
      },
      {
        title: '15. Modificaciones',
        blocks: [
          {
            type: 'p',
            text: 'Podemos modificar esta política. La fecha de actualización figura en la parte superior de la página. Si hay un cambio importante, se te informará en la aplicación.',
          },
        ],
      },
    ],
  },

  safety: {
    title: 'Seguridad',
    summary: 'Verificación de los perfiles, moderación de las fotos, botón Denunciar y consejos de prudencia.',
    intro:
      'Karea quiere que todos puedan conversar con confianza. Esto es lo que hacemos por tu seguridad y lo que puedes hacer para protegerte.',
    articles: [
      {
        title: 'Perfiles verificados',
        blocks: [
          {
            type: 'p',
            text: 'Cada mujer debe verificar su perfil antes de aparecer en la galería y recibir llamadas. Se hace un selfie en directo, que se compara automáticamente con su foto de perfil; en caso de duda, el equipo de Karea lo revisa. La insignia «verificado» muestra que la persona se parece a su foto. Si cambia su foto de perfil, la insignia desaparece hasta una nueva verificación.',
          },
          {
            type: 'p',
            text: 'Atención: la insignia no garantiza las intenciones de una persona. Sé prudente con todo el mundo.',
          },
        ],
      },
      {
        title: 'Fotos revisadas',
        blocks: [
          {
            type: 'list',
            items: [
              'Las fotos deben mostrarte a ti, de forma correcta: sin desnudos, sin lencería, sin contenido sexual.',
              'El equipo de Karea revisa las fotos publicadas y elimina las que no respetan las normas.',
              'Publicar fotos prohibidas, o las de otra persona, puede llevar a la suspensión o al cierre de la cuenta.',
            ],
          },
        ],
      },
      {
        title: 'El botón Denunciar',
        blocks: [
          {
            type: 'p',
            text: 'Si alguien te incomoda, te insulta, te muestra desnudez, te pide dinero, parece menor de edad o usa un perfil falso, denúncialo:',
          },
          {
            type: 'list',
            items: [
              'durante una llamada, con el botón «Denunciar» de la pantalla de llamada;',
              'justo después de una llamada, en la ventana que aparece;',
              'en cualquier momento, desde su perfil.',
            ],
          },
          {
            type: 'p',
            text: 'Elige el motivo y describe lo que pasó. Tu denuncia es confidencial: la persona no sabe que fuiste tú. El equipo de Karea revisa cada denuncia y puede suspender o expulsar la cuenta. La conversación denunciada se guarda hasta que se resuelve la denuncia. Si estás en peligro, contacta primero con la policía de tu país.',
          },
        ],
      },
      {
        title: 'Consejos de prudencia',
        blocks: [
          {
            type: 'list',
            items: [
              'Nunca envíes dinero a un miembro: ni Mobile Money, ni transferencia, ni criptomonedas, ni tarjeta regalo, sea cual sea la historia (enfermedad, billete de transporte, visado, paquete retenido, inversión).',
              'No compartas tu información personal: dirección, lugar de trabajo, número de teléfono, redes sociales, datos bancarios, documento de identidad, códigos recibidos por SMS.',
              'Quédate en Karea para tus llamadas y tus mensajes. Desconfía de quien quiera seguir rápidamente en otro sitio.',
              'Desconfía de las declaraciones de amor muy rápidas y de las historias urgentes: son técnicas de estafa habituales.',
              'No hagas nada delante de la cámara de lo que puedas arrepentirte: grabar una llamada está prohibido, pero una persona deshonesta podría hacerlo.',
              'En caso de chantaje, no pagues, guarda las pruebas, denuncia a la persona y contacta con la policía.',
              'Karea nunca te pedirá tu contraseña, ni dinero fuera de la aplicación.',
            ],
          },
        ],
      },
      {
        title: 'Contactarnos',
        blocks: [
          {
            type: 'p',
            text: 'Para cualquier pregunta de seguridad, escribe a {{email}}. También puedes contactar con atención al cliente desde tu Perfil.',
          },
        ],
      },
    ],
  },

  charter: {
    title: 'Carta de las creadoras',
    summary: 'Las reglas de las mujeres que reciben llamadas: lo que ganan, lo que está prohibido y las sanciones. Es la primera parte de las Condiciones de uso.',
    date: '23 de diciembre de 2026',
    intro: 'Esta carta se dirige a las mujeres que reciben llamadas en Karea (las « creadoras »). Es la primera parte de las Condiciones de uso: las condiciones generales (segunda parte) también se aplican.',
    articles: [
      {
        title: '1. Lo que ganas',
        blocks: [
          {
            type: 'p',
            text: 'Ganas créditos con cada llamada y cada regalo que recibes. Tu parte de los tokens pagados por el hombre:',
          },
          {
            type: 'list',
            items: [
              'llamada con un hombre que te eligió: {{callShare}} de los tokens de la llamada;',
              'llamada al azar (modo Aleatorio): {{hasardShare}} de los tokens de la llamada;',
              'regalo: {{giftShare}} del valor del regalo.',
            ],
          },
          {
            type: 'p',
            text: 'Estas partes pueden cambiar: esta página siempre muestra las vigentes. Tu precio por minuto lo eliges entre los que desbloquea tu nivel (página Ajustes del chat). Las tareas y el apadrinamiento pueden darte créditos adicionales.',
          },
        ],
      },
      {
        title: '2. Retirar tus ganancias',
        blocks: [
          {
            type: 'list',
            items: [
              'Tus créditos se suman a tu saldo, visible en la página Créditos con su valor en el momento del retiro.',
              'Retiro mínimo: {{withdrawalMin}}.',
              'Los retiros se hacen a los medios ofrecidos en la aplicación (por ejemplo Mobile Money). El equipo de Karea revisa cada solicitud antes de pagar.',
              'Los créditos obtenidos con trampas (cuentas falsas, llamadas falsas, llamadas arregladas) se anulan.',
              'No eres empleada de Karea: eres responsable de declarar tus ingresos si la ley de tu país lo exige.',
            ],
          },
        ],
      },
      {
        title: '3. El bono de bienvenida',
        blocks: [
          {
            type: 'p',
            text: 'Después de la verificación de tu rostro, puedes recibir un bono de bienvenida en créditos, mientras queden plazas. Su importe se te indica cuando se abona.',
          },
          {
            type: 'list',
            items: [
              'Un solo bono por persona: tu rostro se compara con los de las mujeres que ya lo recibieron (Política de privacidad, artículo 7).',
              'No se abona, o puede anularse, si el mismo dispositivo o el mismo número de retiro ya fue usado por otra cuenta que lo recibió.',
              'Se retira como tus demás ganancias, a partir del retiro mínimo.',
            ],
          },
        ],
      },
      {
        title: '4. Lo que está prohibido',
        blocks: [
          {
            type: 'p',
            text: 'En Karea está estrictamente prohibido:',
          },
          {
            type: 'list',
            items: [
              'mostrar desnudez o contenido sexual durante las llamadas (y también en las fotos y los mensajes);',
              'dar o pedir un número de teléfono, una red social u otro medio de contacto, o proponer una cita fuera de Karea;',
              'crear un perfil falso o usar las fotos de otra persona;',
              'registrarse antes de los 18 años, o hacer aparecer a una persona menor de 18 años en una llamada, aunque sea en segundo plano;',
              'pedir dinero o regalos fuera de Karea (Mobile Money, transferencia, recarga, tarjeta regalo…);',
              'grabar, filmar o capturar una llamada (captura de pantalla, otro teléfono…), o difundirla;',
              'insultar, amenazar o acosar a una persona;',
              'mostrar, ofrecer o fomentar las drogas, las armas o la violencia;',
              'tener varias cuentas.',
            ],
          },
          {
            type: 'p',
            text: 'Estas reglas también se aplican durante las llamadas que no se graban. Las reglas de conducta de las condiciones generales (segunda parte de las Condiciones de uso, artículo 5) también se aplican.',
          },
        ],
      },
      {
        title: '5. Las sanciones',
        blocks: [
          {
            type: 'p',
            text: 'Si no respetas esta carta, el equipo de Karea puede, según la gravedad:',
          },
          {
            type: 'list',
            items: [
              'enviarte una advertencia que explica la regla no respetada;',
              'suspender tu cuenta durante un tiempo limitado: durante la suspensión, no puedes recibir llamadas ni retirar tus créditos;',
              'expulsar tu cuenta definitivamente.',
            ],
          },
          {
            type: 'p',
            text: 'Las faltas graves (persona menor de 18 años, desnudez o contenido sexual, petición de dinero o estafa, amenazas, drogas, armas o violencia) pueden dar lugar a una expulsión inmediata, sin advertencia, con pérdida de las ganancias: los créditos no retirados se anulan y no se pagan.',
          },
          {
            type: 'list',
            items: [
              'Una expulsión también puede bloquear tus dispositivos y tu número de teléfono, para impedir la creación de una cuenta nueva.',
              'Ves el motivo de la sanción y, en caso de suspensión, su fecha de fin. Puedes impugnarla escribiendo a {{email}}.',
            ],
          },
        ],
      },
      {
        title: '6. Aceptar la carta',
        blocks: [
          {
            type: 'list',
            items: [
              'Aceptas esta carta junto con las Condiciones de uso, marcando al registrarte la casilla « Acepto las Condiciones de uso y la Carta de las creadoras ».',
              'Si ya estabas registrada, habías aceptado las Condiciones de uso: esta carta forma parte de ellas desde ahora y se te aplica, como cualquier modificación de las condiciones (segunda parte, artículo 19). La aplicación te informa una vez; no tienes que hacer nada y tus llamadas siguen con normalidad.',
              'Karea guarda la fecha y la versión de la carta que aceptaste. Si cambia, la aplicación te informa.',
            ],
          },
        ],
      },
    ],
  },
}

export default es
