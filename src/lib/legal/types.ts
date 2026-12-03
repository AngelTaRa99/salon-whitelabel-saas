export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

export interface LegalDoc {
  title: string;
  version: string;
  sections: LegalSection[];
}

/** Datos del salón (el "responsable") que se insertan en el aviso. */
export interface LegalInfo {
  salonName: string;
  legalName: string | null;
  legalAddress: string | null;
  contactEmail: string | null;
}
