import JSZip from 'jszip';

const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

const COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2c221e"/>
      <stop offset="55%" stop-color="#3d2c22"/>
      <stop offset="100%" stop-color="#1f1714"/>
    </linearGradient>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#d4a359"/>
      <stop offset="50%" stop-color="#f0cb85"/>
      <stop offset="100%" stop-color="#c69148"/>
    </linearGradient>
  </defs>
  <rect width="600" height="900" fill="url(#bg)"/>
  <rect x="36" y="36" width="528" height="828" fill="none" stroke="url(#gold)" stroke-width="2" opacity="0.55"/>
  <rect x="48" y="48" width="504" height="804" fill="none" stroke="url(#gold)" stroke-width="0.8" opacity="0.35"/>
  <text x="300" y="150" text-anchor="middle" fill="#e6c891" font-family="Georgia, serif" font-size="18" letter-spacing="6">EDICIÓN LITERARIA FOLIO</text>
  <line x1="190" y1="185" x2="410" y2="185" stroke="url(#gold)" stroke-width="1.5" opacity="0.7"/>
  <text x="300" y="320" text-anchor="middle" fill="#faf5ec" font-family="Georgia, serif" font-size="50" font-weight="bold">Don Quijote</text>
  <text x="300" y="382" text-anchor="middle" fill="#faf5ec" font-family="Georgia, serif" font-size="40">de la Mancha</text>
  <text x="300" y="440" text-anchor="middle" fill="#d9c3a3" font-family="Georgia, serif" font-style="italic" font-size="22">Selección de capítulos</text>
  <g transform="translate(300, 575)" opacity="0.8">
    <circle cx="0" cy="0" r="46" fill="none" stroke="url(#gold)" stroke-width="1.4"/>
    <line x1="-34" y1="-34" x2="34" y2="34" stroke="url(#gold)" stroke-width="2"/>
    <line x1="34" y1="-34" x2="-34" y2="34" stroke="url(#gold)" stroke-width="2"/>
    <polygon points="0,-16 8,24 -8,24" fill="#e6c891" opacity="0.85"/>
  </g>
  <line x1="210" y1="715" x2="390" y2="715" stroke="url(#gold)" stroke-width="1" opacity="0.6"/>
  <text x="300" y="768" text-anchor="middle" fill="#f3e6cf" font-family="Georgia, serif" font-size="24" letter-spacing="2">Miguel de Cervantes</text>
</svg>
`;

const BOOK_CSS = `
body {
  line-height: 1.68;
  margin: 0 auto;
  padding: 0.5rem 0;
}
h1, h2 {
  font-weight: 600;
  line-height: 1.25;
  margin-top: 0.4em;
  margin-bottom: 0.9em;
}
h1 {
  font-size: 1.65em;
}
h2 {
  font-size: 1.25em;
}
.chapter-kicker {
  font-size: 0.78em;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.65;
  margin-bottom: 0.4em;
}
p {
  margin-top: 0;
  margin-bottom: 1em;
  text-indent: 0;
}
blockquote {
  margin: 1.3em 1.2em;
  padding-left: 1em;
  border-left: 2px solid currentColor;
  font-style: italic;
  opacity: 0.88;
}
figure {
  margin: 1.4em auto;
  text-align: center;
}
figcaption {
  margin-top: 0.5em;
  font-size: 0.85em;
  opacity: 0.72;
  font-style: italic;
}
aside.footnote {
  margin-top: 2em;
  padding-top: 0.8em;
  border-top: 1px solid currentColor;
  font-size: 0.86em;
  opacity: 0.85;
}
`;

function wrapChapterXhtml(title: string, bodyHtml: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="es" lang="es">
<head>
  <meta charset="utf-8"/>
  <title>${title}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

const CHAPTERS = [
  {
    id: 'ch01',
    href: 'ch01.xhtml',
    title: 'Nota preliminar',
    body: `
  <div class="chapter-kicker">Edición de muestra</div>
  <h1>El ingenioso hidalgo don Quijote de la Mancha</h1>
  <p>Esta selección reúne tres pasajes célebres de la obra maestra de Miguel de Cervantes Saavedra, publicada originalmente en 1605. Sirve para explorar todas las herramientas de lectura de Folio: personalización tipográfica, índice de capítulos, búsqueda de texto, marcadores, resaltados con notas y lectura en voz alta.</p>
  <blockquote>«La libertad, Sancho, es uno de los más preciosos dones que a los hombres dieron los cielos; con ella no pueden igualarse los tesoros que encierra la tierra ni el mar encubre.»</blockquote>
  <p>Prueba seleccionar cualquier frase para resaltarla o añadir una nota, ajustar el tamaño de letra y los márgenes desde el menú de apariencia, o activar la lectura en voz alta desde la barra superior.</p>
`,
  },
  {
    id: 'ch02',
    href: 'ch02.xhtml',
    title: 'Capítulo I. De la condición y ejercicio del famoso hidalgo',
    body: `
  <div class="chapter-kicker">Capítulo I</div>
  <h1>Que trata de la condición y ejercicio del famoso hidalgo don Quijote de la Mancha</h1>
  <p>En un lugar de la Mancha<a epub:type="noteref" role="doc-noteref" href="#fn-mancha">1</a>, de cuyo nombre no quiero acordarme, no ha mucho tiempo que vivía un hidalgo de los de lanza en astillero, adarga antigua, rocín flaco y galgo corredor. Una olla de algo más vaca que carnero, salpicón las más noches, duelos y quebrantos los sábados, lantejas los viernes, algún palomino de añadidura los domingos, consumían las tres partes de su hacienda.</p>
  <p>El resto della concluían sayo de velarte, calzas de velludo para las fiestas, con sus pantuflos de lo mesmo, y los días de entresemana se honraba con su vellorí de lo más fino. Tenía en su casa una ama que pasaba de los cuarenta, y una sobrina que no llegaba a los veinte, y un mozo de campo y plaza, que así ensillaba el rocín como tomaba la podadera.</p>
  <p>Frisaba la edad de nuestro hidalgo con los cincuenta años; era de complexión recia, seco de carnes, enjuto de rostro, gran madrugador y amigo de la caza. Quieren decir que tenía el sobrenombre de Quijada, o Quesada, que en esto hay alguna diferencia en los autores que deste caso escriben; aunque, por conjeturas verosímiles, se deja entender que se llamaba Quijana. Pero esto importa poco a nuestro cuento; basta que en la narración dél no se salga un punto de la verdad.</p>
  <p>Es, pues, de saber que este sobredicho hidalgo, los ratos que estaba ocioso —que eran los más del año—, se daba a leer libros de caballerías, con tanta afición y gusto, que olvidó casi de todo punto el ejercicio de la caza, y aun la administración de su hacienda; y llegó a tanto su curiosidad y desatino en esto, que vendió muchas hanegas de tierra de sembradura para comprar libros de caballerías en que leer, y así, llevó a su casa todos cuantos pudo haber dellos.</p>
  <p>En resolución, él se enfrascó tanto en su lectura, que se le pasaban las noches leyendo de claro en claro, y los días de turbio en turbio; y así, del poco dormir y del mucho leer, se le secó el celebro de manera que vino a perder el juicio. Llenósele la fantasía de todo aquello que leía en los libros, así de encantamentos como de pendencias, batallas, desafíos, heridas, requiebros, amores, tormentas y disparates imposibles.</p>
  <p>Limpias, pues, sus armas, hecho del morrión celada, puesto nombre a su rocín y confirmándose a sí mismo, se dio a entender que no le faltaba otra cosa sino buscar una dama de quien enamorarse; porque el caballero andante sin amores era árbol sin hojas y sin fruto y cuerpo sin alma.</p>
  <aside id="fn-mancha" epub:type="footnote" class="footnote">
    <p><strong>1. La Mancha:</strong> Comarca histórica situada entre las actuales provincias de Toledo, Ciudad Real, Cuenca y Albacete.</p>
  </aside>
`,
  },
  {
    id: 'ch03',
    href: 'ch03.xhtml',
    title: 'Capítulo II. De la primera salida de su tierra',
    body: `
  <div class="chapter-kicker">Capítulo II</div>
  <h1>Que trata de la primera salida que de su tierra hizo el ingenioso don Quijote</h1>
  <p>Hechas, pues, estas prevenciones, no quiso aguardar más tiempo a poner en efeto su pensamiento, apretándole a ello la falta que él pensaba que hacía en el mundo su tardanza, según eran los agravios que pensaba deshacer, tuertos que enderezar, sinrazones que emendar, y abusos que mejorar, y deudas que satisfacer.</p>
  <p>Y así, sin dar parte a persona alguna de su intención y sin que nadie le viese, una mañana, antes del día —que era uno de los calurosos del mes de julio—, se armó de todas sus armas, subió sobre Rocinante, puesta su mal compuesta celada, embrazó su adarga, tomó su lanza y por la puerta falsa de un corral salió al campo con grandísimo contento y alborozo de ver con cuánta facilidad había dado principio a su buen deseo.</p>
  <p>Apenas se vio en el campo, cuando le asaltó un pensamiento terrible, y tal, que por poco le hiciera dejar la comenzada empresa; y fue que le vino a la memoria que no era armado caballero, y que, conforme a ley de caballería, ni podía ni debía tomar armas con ningún caballero; y puesto que lo fuera, había de llevar armas blancas, como novel caballero, sin empresa en el escudo, hasta que por su esfuerzo la ganase.</p>
  <p>Con estos iba ensartando otros disparates, todos al modo de los que sus libros le habían enseñado, imitando en cuanto podía su lenguaje. Con esto caminaba tan despacio, y el sol entraba tan apriesa y con tanto ardor, que fuera bastante a derretirle los sesos, si algunos tuviera.</p>
  <p>Casi todo aquel día caminó sin acontecerle cosa que de contar fuese, de lo cual se desesperaba, porque quisiera topar luego luego con quien hacer experiencia del valor de su fuerte brazo. Autores hay que dicen que la primera aventura que le avino fue la de Puerto Lápice; otros dicen que la de los molinos de viento; pero lo que yo he podido averiguar en este caso, y lo que he hallado escrito en los anales de la Mancha, es que él anduvo todo aquel día, y, al anochecer, su rocín y él se hallaron cansados y muertos de hambre.</p>
`,
  },
  {
    id: 'ch04',
    href: 'ch04.xhtml',
    title: 'Capítulo VIII. De la espantable aventura de los molinos de viento',
    body: `
  <div class="chapter-kicker">Capítulo VIII</div>
  <h1>Del buen suceso que el valeroso don Quijote tuvo en la espantable y jamás imaginada aventura de los molinos de viento</h1>
  <figure>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 180" width="320" height="160" role="img" aria-label="Ilustración de molinos de viento en la llanura manchega">
      <rect width="360" height="180" rx="10" fill="#efe6d5"/>
      <path d="M0 140 Q90 124 180 138 T360 134 L360 180 L0 180 Z" fill="#c7b299"/>
      <g transform="translate(180,95)">
        <rect x="-18" y="-10" width="36" height="58" rx="4" fill="#5c4738"/>
        <polygon points="-22,-10 0,-32 22,-10" fill="#8c5a3c"/>
        <g stroke="#3d2c22" stroke-width="3">
          <line x1="-42" y1="-42" x2="42" y2="42"/>
          <line x1="42" y1="-42" x2="-42" y2="42"/>
        </g>
        <circle cx="0" cy="-4" r="5" fill="#d4a359"/>
      </g>
      <circle cx="295" cy="42" r="16" fill="#e6b86a" opacity="0.85"/>
    </svg>
    <figcaption>Ilustración: los molinos de viento en el campo de Montiel.</figcaption>
  </figure>
  <p>En esto, descubrieron treinta o cuarenta molinos de viento que hay en aquel campo, y así como don Quijote los vio, dijo a su escudero:</p>
  <p>—La ventura va guiando nuestras cosas mejor de lo que acertáramos a desear; porque ves allí, amigo Sancho Panza, donde se descubren treinta, o pocos más, desaforados gigantes, con quien pienso hacer batalla y quitarles a todos las vidas, con cuyos despojos comenzaremos a enriquecer; que esta es buena guerra, y es gran servicio de Dios quitar tan mala simiente de sobre la faz de la tierra.</p>
  <p>—¿Qué gigantes? —dijo Sancho Panza.</p>
  <p>—Aquellos que allí ves —respondió su amo— de los brazos largos, que los suelen tener algunos de casi dos leguas.</p>
  <p>—Mire vuestra merced —respondió Sancho— que aquellos que allí se parecen no son gigantes, sino molinos de viento, y lo que en ellos parecen brazos son las aspas, que, volteadas del viento, hacen andar la piedra del molino.</p>
  <p>—Bien parece —respondió don Quijote— que no estás cursado en esto de las aventuras: ellos son gigantes; y si tienes miedo, quítate de ahí, y ponte en oración en el espacio que yo voy a entrar con ellos en fiera y desigual batalla.</p>
  <p>Y diciendo esto, dio de espuelas a su caballo Rocinante, sin atender a las voces que su escudero Sancho le daba, advirtiéndole que sin duda alguna eran molinos de viento, y no gigantes, aquellos que iba a acometer. Pero él iba tan puesto en que eran gigantes, que ni oía las voces de su escudero Sancho, ni echaba de ver, aunque estaba ya bien cerca, lo que eran; antes iba diciendo en voces altas:</p>
  <p>—¡Non fuyades, cobardes y viles criaturas, que un solo caballero es el que os acomete!</p>
  <p>Levantóse en esto un poco de viento, y las grandes aspas comenzaron a moverse, lo cual visto por don Quijote, dijo:</p>
  <p>—Pues aunque mováis más brazos que los del gigante Briareo, me lo habéis de pagar.</p>
  <p>Y en diciendo esto, y encomendándose de todo corazón a su señora Dulcinea, pidiéndole que en tal trance le socorriese, bien cubierto de su rodela, con la lanza en el ristre, arremetió a todo el galope de Rocinante y embistió con el primero molino que estaba delante; y dándole una lanzada en el aspa, la volvió el viento con tanta furia, que hizo la lanza pedazos, llevándose tras sí al caballo y al caballero, que fue rodando muy maltrecho por el campo.</p>
  <p>Acudió Sancho Panza a socorrerle, a todo el correr de su asno, y cuando llegó halló que no se podía menear: tal fue el golpe que dio con él Rocinante.</p>
  <p>—¡Válame Dios! —dijo Sancho—. ¿No le dije yo a vuestra merced que mirase bien lo que hacía, que no eran sino molinos de viento, y no lo podía ignorar sino quien llevase otros tales en la cabeza?</p>
  <p>—Calla, amigo Sancho —respondió don Quijote—, que las cosas de la guerra más que otras están sujetas a continua mudanza; cuanto más, que yo pienso, y es así verdad, que aquel sabio Frestón que me robó el aposento y los libros ha vuelto estos gigantes en molinos, por quitarme la gloria de su vencimiento: tal es la enemistad que me tiene; mas al cabo al cabo, han de poder poco sus malas artes contra la bondad de mi espada.</p>
`,
  },
];

const CONTENT_OPF = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="es">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:folio-sample-quijote-2026</dc:identifier>
    <dc:title>Don Quijote de la Mancha (Selección)</dc:title>
    <dc:creator>Miguel de Cervantes Saavedra</dc:creator>
    <dc:language>es</dc:language>
    <dc:publisher>Folio Biblioteca Clásica</dc:publisher>
    <dc:description>Selección de pasajes clásicos de Don Quijote de la Mancha preparada como libro de muestra para Folio.</dc:description>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
    <meta name="cover" content="cover-image"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles.css" media-type="text/css"/>
    <item id="cover-image" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>
${CHAPTERS.map(
  (ch) =>
    `    <item id="${ch.id}" href="${ch.href}" media-type="application/xhtml+xml"/>`,
).join('\n')}
  </manifest>
  <spine toc="ncx">
${CHAPTERS.map((ch) => `    <itemref idref="${ch.id}"/>`).join('\n')}
  </spine>
</package>
`;

const NAV_XHTML = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="es" lang="es">
<head>
  <meta charset="utf-8"/>
  <title>Índice</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Índice</h1>
    <ol>
${CHAPTERS.map((ch) => `      <li><a href="${ch.href}">${ch.title}</a></li>`).join('\n')}
    </ol>
  </nav>
</body>
</html>
`;

const TOC_NCX = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:uuid:folio-sample-quijote-2026"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle>
    <text>Don Quijote de la Mancha (Selección)</text>
  </docTitle>
  <navMap>
${CHAPTERS.map(
  (ch, idx) => `    <navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}">
      <navLabel><text>${ch.title}</text></navLabel>
      <content src="${ch.href}"/>
    </navPoint>`,
).join('\n')}
  </navMap>
</ncx>
`;

export async function createSampleEpubBuffer(): Promise<{
  name: string;
  buffer: ArrayBuffer;
  isSample: true;
}> {
  const zip = new JSZip();

  // Según la especificación EPUB, mimetype debe ser la primera entrada y sin compresión
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', CONTAINER_XML);
  zip.file('OEBPS/content.opf', CONTENT_OPF);
  zip.file('OEBPS/nav.xhtml', NAV_XHTML);
  zip.file('OEBPS/toc.ncx', TOC_NCX);
  zip.file('OEBPS/styles.css', BOOK_CSS);
  zip.file('OEBPS/cover.svg', COVER_SVG);

  for (const ch of CHAPTERS) {
    zip.file(`OEBPS/${ch.href}`, wrapChapterXhtml(ch.title, ch.body));
  }

  const buffer = await zip.generateAsync({
    type: 'arraybuffer',
    mimeType: 'application/epub+zip',
  });

  return {
    name: 'Don-Quijote-Muestra.epub',
    buffer,
    isSample: true,
  };
}
