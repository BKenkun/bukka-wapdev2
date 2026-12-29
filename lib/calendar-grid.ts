import type { CalendarLanguage, CalendarWeekStart } from "./calendar-config"

export const CALENDAR_MONTH_NAMES: Record<CalendarLanguage, readonly string[]> = {
  es: [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ],
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  fr: [
    "Janvier",
    "Février",
    "Mars",
    "Avril",
    "Mai",
    "Juin",
    "Juillet",
    "Août",
    "Septembre",
    "Octobre",
    "Novembre",
    "Décembre",
  ],
  de: [
    "Januar",
    "Februar",
    "März",
    "April",
    "Mai",
    "Juni",
    "Juli",
    "August",
    "September",
    "Oktober",
    "November",
    "Dezember",
  ],
  pt: [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ],
  it: [
    "Gennaio",
    "Febbraio",
    "Marzo",
    "Aprile",
    "Maggio",
    "Giugno",
    "Luglio",
    "Agosto",
    "Settembre",
    "Ottobre",
    "Novembre",
    "Dicembre",
  ],
}

/** Indexed starting from Sunday (0) .. Saturday (6) */
const WEEKDAY_LABELS_SUNDAY_FIRST: Record<CalendarLanguage, readonly string[]> = {
  es: ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"],
  en: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
  fr: ["DIM", "LUN", "MAR", "MER", "JEU", "VEN", "SAM"],
  de: ["SO", "MO", "DI", "MI", "DO", "FR", "SA"],
  pt: ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"],
  it: ["DOM", "LUN", "MAR", "MER", "GIO", "VEN", "SAB"],
}

export const CALENDAR_EDITORIAL_COPY: Record<
  CalendarLanguage,
  {
    collectorEdition: string
    coverSubtitle: string
    featuring: string
    indexTitle: string
    indexSubtitle: string
    editionNumber: string
    twelvePlates: string
  }
> = {
  es: {
    collectorEdition: "EDICIÓN DIGITAL COLECCIONISTA",
    coverSubtitle: "12 LÁMINAS EDITORIALES",
    featuring: "CON",
    indexTitle: "Índice de Colección",
    indexSubtitle: "Doce láminas editoriales seleccionadas",
    editionNumber: "Edición",
    twelvePlates: "12 LÁMINAS · ALTA RESOLUCIÓN",
  },
  en: {
    collectorEdition: "COLLECTOR DIGITAL EDITION",
    coverSubtitle: "12 EDITORIAL PLATES",
    featuring: "FEATURING",
    indexTitle: "Collection Index",
    indexSubtitle: "Twelve curated editorial plates",
    editionNumber: "Edition",
    twelvePlates: "12 PLATES · HIGH RESOLUTION",
  },
  fr: {
    collectorEdition: "ÉDITION NUMÉRIQUE COLLECTOR",
    coverSubtitle: "12 PLANCHES ÉDITORIALES",
    featuring: "AVEC",
    indexTitle: "Index de Collection",
    indexSubtitle: "Douze planches éditoriales sélectionnées",
    editionNumber: "Édition",
    twelvePlates: "12 PLANCHES · HAUTE RÉSOLUTION",
  },
  de: {
    collectorEdition: "SAMMLER-DIGITALAUSGABE",
    coverSubtitle: "12 EDITORIAL-TAFELN",
    featuring: "MIT",
    indexTitle: "Sammlungsindex",
    indexSubtitle: "Zwölf kuratierte Editorial-Tafeln",
    editionNumber: "Ausgabe",
    twelvePlates: "12 TAFELN · HOHE AUFLÖSUNG",
  },
  pt: {
    collectorEdition: "EDIÇÃO DIGITAL DE COLECIONADOR",
    coverSubtitle: "12 LÂMINAS EDITORIAIS",
    featuring: "COM",
    indexTitle: "Índice da Coleção",
    indexSubtitle: "Doze lâminas editoriais selecionadas",
    editionNumber: "Edição",
    twelvePlates: "12 LÂMINAS · ALTA RESOLUÇÃO",
  },
  it: {
    collectorEdition: "EDIZIONE DIGITALE DA COLLEZIONE",
    coverSubtitle: "12 TAVOLE EDITORIALI",
    featuring: "CON",
    indexTitle: "Indice della Collezione",
    indexSubtitle: "Dodici tavole editoriali selezionate",
    editionNumber: "Edizione",
    twelvePlates: "12 TAVOLE · ALTA RISOLUZIONE",
  },
}

export interface CalendarDayCell {
  day: number | null
  isSunday: boolean
  isWeekend: boolean
}

export interface CalendarMonthGrid {
  year: number
  monthNumber: number // 1..12
  monthName: string
  weekdays: string[]
  daysInMonth: number
  weeks: CalendarDayCell[][]
}

export function getMonthName(monthIndex0: number, language: CalendarLanguage): string {
  const names = CALENDAR_MONTH_NAMES[language] || CALENDAR_MONTH_NAMES.es
  return names[Math.max(0, Math.min(11, monthIndex0))]
}

export function getWeekdayHeaders(
  language: CalendarLanguage,
  weekStart: CalendarWeekStart
): string[] {
  const sunFirst = WEEKDAY_LABELS_SUNDAY_FIRST[language] || WEEKDAY_LABELS_SUNDAY_FIRST.es
  if (weekStart === "sunday") return [...sunFirst]
  return [...sunFirst.slice(1), sunFirst[0]]
}

export function buildMonthGrid(
  year: number,
  monthIndex0: number,
  language: CalendarLanguage,
  weekStart: CalendarWeekStart
): CalendarMonthGrid {
  const safeMonth = Math.max(0, Math.min(11, Math.round(monthIndex0)))
  const firstDayDate = new Date(Date.UTC(year, safeMonth, 1))
  const daysInMonth = new Date(Date.UTC(year, safeMonth + 1, 0)).getUTCDate()
  const firstDowSun = firstDayDate.getUTCDay() // 0=Sun..6=Sat

  const leadingBlanks =
    weekStart === "monday" ? (firstDowSun === 0 ? 6 : firstDowSun - 1) : firstDowSun

  const flatCells: CalendarDayCell[] = []
  for (let i = 0; i < leadingBlanks; i++) {
    flatCells.push({ day: null, isSunday: false, isWeekend: false })
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dow = new Date(Date.UTC(year, safeMonth, day)).getUTCDay()
    flatCells.push({
      day,
      isSunday: dow === 0,
      isWeekend: dow === 0 || dow === 6,
    })
  }

  while (flatCells.length % 7 !== 0) {
    flatCells.push({ day: null, isSunday: false, isWeekend: false })
  }

  const weeks: CalendarDayCell[][] = []
  for (let i = 0; i < flatCells.length; i += 7) {
    weeks.push(flatCells.slice(i, i + 7))
  }

  return {
    year,
    monthNumber: safeMonth + 1,
    monthName: getMonthName(safeMonth, language),
    weekdays: getWeekdayHeaders(language, weekStart),
    daysInMonth,
    weeks,
  }
}

/**
 * Ensures text safely encodes in PDF standard WinAnsi fonts (Latin-1 + euro/em-dash/middle-dot)
 * without throwing on emojis or unsupported scripts.
 */
export function toPdfWinAnsiText(input: string | null | undefined): string {
  if (!input) return ""
  return input
    .normalize("NFC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF\u20AC\u2013\u2014\u2022]/g, "")
    .trim()
}
