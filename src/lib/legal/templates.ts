import { LEGAL_VERSION } from "./version";
import type { LegalDoc, LegalInfo } from "./types";

/**
 * Textos legales (borrador técnico sujeto a revisión de un abogado; ver
 * docs/plan-fase-2.md, sección 9). Son plantillas: el salón es el RESPONSABLE de los
 * datos de sus clientes y la plataforma es la ENCARGADA. Cualquier cambio de texto
 * exige subir LEGAL_VERSION (ver version.ts).
 */

export function responsibleName(info: LegalInfo): string {
  return info.legalName?.trim() || info.salonName;
}

function contactLine(info: LegalInfo): string {
  return info.contactEmail
    ? `Correo para solicitudes de privacidad: ${info.contactEmail}.`
    : "Para ejercer tus derechos, solicita al salón sus datos de contacto de privacidad directamente en el establecimiento.";
}

/** Nombre del operador de la plataforma (variable de entorno opcional, solo servidor). */
export function platformName(): string {
  return process.env.PLATFORM_LEGAL_NAME?.trim() || "el operador de la plataforma de reservas";
}

export function privacyNotice(info: LegalInfo): LegalDoc {
  const who = responsibleName(info);
  return {
    title: "Aviso de privacidad integral",
    version: LEGAL_VERSION,
    sections: [
      {
        heading: "1. Quién es el responsable de tus datos",
        paragraphs: [
          `${who} (en adelante, “el salón”) es el responsable del tratamiento de tus datos personales, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares.`,
          info.legalAddress ? `Domicilio: ${info.legalAddress}.` : "Domicilio: el del establecimiento donde recibes el servicio.",
          contactLine(info),
        ],
      },
      {
        heading: "2. Qué datos personales recabamos",
        paragraphs: ["Al reservar en línea recabamos los siguientes datos:"],
        items: [
          "Nombre y teléfono (obligatorios).",
          "Correo electrónico (opcional).",
          "Datos de tu cita: servicio, especialista, fecha y hora.",
          "Las notas que decidas escribir al reservar.",
        ],
      },
      {
        heading: "3. Datos sensibles",
        paragraphs: [
          "No te pedimos datos personales sensibles (por ejemplo, de salud). Te pedimos no incluirlos en el campo de notas. Si los escribes por tu cuenta, entendemos que autorizas expresamente al salón a usarlos solo para prestarte el servicio que solicitaste.",
        ],
      },
      {
        heading: "4. Para qué usamos tus datos",
        paragraphs: ["Finalidades necesarias para el servicio (no requieren una autorización adicional):"],
        items: [
          "Agendar, gestionar, confirmar y modificar tu cita.",
          "Contactarte por teléfono, WhatsApp o correo sobre esa cita.",
          "Llevar el historial de tu atención y el control de caja del salón.",
          "Atender tus solicitudes, dudas y aclaraciones.",
        ],
      },
      {
        heading: "5. Finalidad adicional (con tu autorización)",
        paragraphs: [
          "Si lo autorizas al reservar, enviarte recordatorios automáticos de tu cita por correo electrónico. Es opcional: no autorizarlo no afecta el servicio, y puedes retirar tu autorización en cualquier momento por el medio indicado en la sección 7.",
          "No usamos tus datos para publicidad ni los vendemos.",
        ],
      },
      {
        heading: "6. Con quién compartimos tus datos",
        paragraphs: [
          `El salón usa una plataforma de reservas operada por ${platformName()}, que guarda y procesa tus datos por cuenta del salón (como “encargada”), sin usarlos para fines propios. Para ello se apoya en proveedores de alojamiento, base de datos y envío de correo que tratan los datos bajo las mismas obligaciones de confidencialidad y seguridad.`,
          "No transferimos tus datos a terceros, salvo que una autoridad competente lo requiera conforme a la ley.",
        ],
      },
      {
        heading: "7. Tus derechos (ARCO) y cómo ejercerlos",
        paragraphs: [
          "Tienes derecho de acceso (conocer qué datos tenemos), rectificación (corregirlos), cancelación (eliminarlos) y oposición (que no se usen para ciertos fines), conocidos como derechos ARCO. También puedes retirar tu consentimiento.",
          `Envía tu solicitud con tu nombre, una forma de identificarte, la descripción clara de lo que pides y un medio para responderte. ${contactLine(info)}`,
          "Al cancelar tus datos, el salón elimina tu nombre, teléfono, correo y notas; puede conservar sin identificarte el registro de la cita y de su cobro para fines contables y legales.",
        ],
      },
      {
        heading: "8. Cuánto tiempo conservamos tus datos",
        paragraphs: [
          "Mientras mantengas una relación con el salón y sea necesario para las finalidades de este aviso. Después, o cuando lo solicites, se eliminan o se anonimizan, salvo lo que la ley exija conservar.",
        ],
      },
      {
        heading: "9. Seguridad",
        paragraphs: [
          "Aplicamos medidas administrativas, técnicas y físicas razonables: conexiones cifradas, acceso restringido por salón y por rol, y bases de datos protegidas contra consultas no autorizadas.",
        ],
      },
      {
        heading: "10. Cambios a este aviso",
        paragraphs: [
          "Publicaremos cualquier cambio en esta página, con su versión y fecha. Si cambian las finalidades, te pediremos tu consentimiento de nuevo.",
          "Si consideras que tu derecho a la protección de datos personales ha sido vulnerado, puedes acudir a la Secretaría Anticorrupción y Buen Gobierno, autoridad en la materia.",
        ],
      },
    ],
  };
}

/** Texto corto del formulario de reserva (aviso simplificado); enlaza al integral. */
export function privacyNoticeShort(info: LegalInfo): string {
  const who = responsibleName(info);
  const contact = info.contactEmail ? ` Escribe a ${info.contactEmail} para ejercer tus derechos de acceso, rectificación, cancelación u oposición.` : "";
  return `${who} usará tu nombre, teléfono, correo (si lo das) y los datos de tu cita para agendarla, gestionarla y contactarte sobre ella.${contact}`;
}

export function termsOfUse(info: LegalInfo): LegalDoc {
  const who = responsibleName(info);
  return {
    title: "Términos de uso de la reserva en línea",
    version: LEGAL_VERSION,
    sections: [
      {
        heading: "1. Quién presta el servicio",
        paragraphs: [
          `Las citas se reservan con ${who}. El salón es quien presta el servicio, fija sus precios y horarios y decide sobre tu cita. La plataforma de reservas es solo la herramienta tecnológica que usa el salón.`,
        ],
      },
      {
        heading: "2. Cómo funciona tu reserva",
        paragraphs: [
          "Al reservar nos das datos verdaderos y completos. Tu cita queda pendiente hasta que el salón la confirme, y el salón puede contactarte por teléfono o WhatsApp para confirmarla o ajustarla.",
          "Solo se permiten citas dentro de los horarios publicados y con un número limitado de citas próximas por teléfono, para evitar reservas indebidas.",
        ],
      },
      {
        heading: "3. Cancelar o cambiar tu cita",
        paragraphs: [
          "Avisa al salón con la mayor anticipación posible por WhatsApp o teléfono. El salón puede establecer un plazo mínimo para cancelar o cambiar tu cita y te lo informará.",
        ],
      },
      {
        heading: "4. Llegada y asistencia",
        paragraphs: [
          "Llega puntual. Si no puedes asistir y no avisas, el salón puede liberar tu horario y tomarlo en cuenta para futuras reservas.",
        ],
      },
      {
        heading: "5. Precios y pago",
        paragraphs: [
          "El precio que ves al reservar es el del servicio elegido. El pago se hace directamente en el salón, por los medios que este acepte; la reserva en línea no cobra nada.",
        ],
      },
      {
        heading: "6. Uso adecuado",
        paragraphs: [
          "No uses la reserva en línea para hacer citas falsas, saturar el sistema o suplantar a otra persona. El salón puede cancelar citas que parezcan abusivas.",
        ],
      },
      {
        heading: "7. Responsabilidad",
        paragraphs: [
          "El servicio de belleza o cuidado personal lo presta y es responsabilidad del salón. La plataforma procura que la reserva en línea esté disponible, pero no garantiza que funcione sin interrupciones.",
        ],
      },
      {
        heading: "8. Tus datos personales",
        paragraphs: ["El tratamiento de tus datos se rige por el aviso de privacidad del salón, que puedes consultar en cualquier momento."],
      },
      {
        heading: "9. Cambios y ley aplicable",
        paragraphs: [
          "Podemos actualizar estos términos; la versión vigente es la publicada en esta página. Estos términos se rigen por las leyes de los Estados Unidos Mexicanos y, para cualquier controversia, por los tribunales competentes en México.",
        ],
      },
    ],
  };
}

/** Términos del servicio entre la plataforma y el salón (incluye el encargo de datos). */
export function serviceTerms(): LegalDoc {
  const platform = platformName();
  return {
    title: "Términos del servicio para salones y encargo de datos personales",
    version: LEGAL_VERSION,
    sections: [
      {
        heading: "1. Objeto",
        paragraphs: [
          `${platform} (“la plataforma”) pone a disposición del salón una herramienta de reservas, agenda, clientes y caja. Al aceptar estos términos, el dueño del salón actúa en nombre de este.`,
        ],
      },
      {
        heading: "2. Roles frente a los datos personales",
        paragraphs: [
          "El salón es el responsable de los datos personales de sus clientes: decide para qué y cómo se usan. La plataforma es la encargada: los trata solo por cuenta del salón y siguiendo sus instrucciones, que son las funciones del servicio y lo que el salón configure.",
        ],
      },
      {
        heading: "3. Obligaciones del salón",
        items: [
          "Capturar sus datos legales (nombre o razón social, domicilio y correo de privacidad) en el panel, para que su aviso de privacidad sea completo.",
          "Tener un fundamento legal para tratar los datos de sus clientes y poner a su disposición el aviso de privacidad antes de recabarlos (el portal de reservas lo muestra y registra su aceptación).",
          "Atender las solicitudes de acceso, rectificación, cancelación y oposición de sus clientes; la plataforma ofrece herramientas para ello (por ejemplo, anonimizar un cliente).",
          "No capturar datos personales sensibles sin el consentimiento expreso del titular y proteger las credenciales de acceso de su personal.",
        ],
      },
      {
        heading: "4. Obligaciones de la plataforma como encargada",
        items: [
          "Tratar los datos únicamente para prestar el servicio al salón, sin usarlos para fines propios ni transferirlos, salvo mandato de autoridad competente.",
          "Guardar confidencialidad y aplicar medidas de seguridad administrativas, técnicas y físicas, incluido el aislamiento de datos entre salones.",
          "Apoyarse solo en proveedores de infraestructura (alojamiento, base de datos y envío de correo) que asuman obligaciones equivalentes, y mantenerlos informados al salón cuando lo pida.",
          "Avisar al salón sin demora si detecta una vulneración de seguridad que afecte de forma significativa los derechos de los titulares.",
          "Al terminar la relación, suprimir o devolver los datos del salón, salvo lo que la ley obligue a conservar.",
        ],
      },
      {
        heading: "5. Suspensión y terminación",
        paragraphs: [
          "La plataforma puede suspender el servicio por falta de pago o uso indebido. El salón puede terminar el servicio en cualquier momento y pedir la entrega o eliminación de sus datos.",
        ],
      },
      {
        heading: "6. Cambios y ley aplicable",
        paragraphs: [
          "La plataforma puede actualizar estos términos y pedirá al dueño aceptar la nueva versión. Se rigen por las leyes de los Estados Unidos Mexicanos y los tribunales competentes en México.",
        ],
      },
    ],
  };
}

/** ¿El salón ya capturó los datos que exige el aviso de privacidad? */
export function legalInfoComplete(info: LegalInfo): boolean {
  return Boolean(info.legalName?.trim() && info.legalAddress?.trim() && info.contactEmail?.trim());
}
