/**
 * Centralized date utilities for the entire application.
 * All dates should reference this module for consistency.
 * 
 * Uses real-time Ecuador timezone
 */

/**
 * FIXED SYSTEM DATE - Single source of truth for the entire application
 * This is the mandatory base date: 04/02/2026
 * All forms, payments, and records must use this date by default.
 */
const FIXED_SYSTEM_DATE = {
  year: 2026,
  month: 2, // February (1-indexed)
  day: 4,
};

/**
 * Get the current system date (fixed to 04/02/2026)
 * This is the ONLY source of truth for the application's current date.
 */
export function getSystemDate(): Date {
  // Return fixed date as local date (no timezone conversion)
  return new Date(FIXED_SYSTEM_DATE.year, FIXED_SYSTEM_DATE.month - 1, FIXED_SYSTEM_DATE.day);
}

/**
 * Get the current system year
 */
export function getSystemYear(): number {
  return getSystemDate().getFullYear();
}

/**
 * Get the current system month (1-12)
 */
export function getSystemMonth(): number {
  return getSystemDate().getMonth() + 1;
}

/**
 * Get the current system day of month
 */
export function getSystemDay(): number {
  return getSystemDate().getDate();
}

/**
 * Get a formatted date string for forms (YYYY-MM-DD)
 */
export function getSystemDateString(): string {
  const d = getSystemDate();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get formatted date for display in Spanish
 */
export function getFormattedSystemDate(): string {
  return getSystemDate().toLocaleDateString('es-EC', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Check if a birth date matches today's date (month and day)
 * Uses direct string parsing to avoid timezone issues
 */
export function isBirthdayToday(birthDate: string | null): boolean {
  if (!birthDate) return false;
  
  const today = getSystemDate();
  const todayMonth = today.getMonth() + 1;
  const todayDay = today.getDate();
  
  // Parse birth date directly from string to avoid timezone issues
  const parts = birthDate.split('-');
  if (parts.length !== 3) return false;
  
  const birthMonth = parseInt(parts[1], 10);
  const birthDay = parseInt(parts[2], 10);
  
  return birthMonth === todayMonth && birthDay === todayDay;
}

/**
 * Get fiscal year info (July to June)
 * For date 29/01/2025: Current fiscal year is 2024 (July 2024 - June 2025)
 */
export function getFiscalYearInfo(): {
  fiscalYear: number;
  startMonth: number;
  endMonth: number;
  currentCalendarYear: number;
  nextCalendarYear: number;
} {
  const date = getSystemDate();
  const month = date.getMonth() + 1; // 1-12
  const year = date.getFullYear();
  
  // Fiscal year runs July to June
  // If we're in Jan-June, fiscal year started previous year
  // If we're in Jul-Dec, fiscal year started this year
  const fiscalYear = month >= 7 ? year : year - 1;
  
  return {
    fiscalYear,
    startMonth: 7, // July
    endMonth: 6, // June
    currentCalendarYear: fiscalYear,
    nextCalendarYear: fiscalYear + 1,
  };
}

/**
 * Get all 12 months of the current fiscal year with their years
 * Returns array of {month, year} for July to June
 */
export function getFiscalYearMonths(): Array<{ month: number; year: number; monthIndex: number }> {
  const { fiscalYear } = getFiscalYearInfo();
  const months = [];
  
  // July to December (year = fiscalYear)
  for (let m = 7; m <= 12; m++) {
    months.push({ month: m, year: fiscalYear, monthIndex: m - 7 });
  }
  
  // January to June (year = fiscalYear + 1)
  for (let m = 1; m <= 6; m++) {
    months.push({ month: m, year: fiscalYear + 1, monthIndex: m + 5 });
  }
  
  return months;
}

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export const FISCAL_MONTH_ORDER = [
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio'
];

/**
 * Format a date string (YYYY-MM-DD) for display without timezone conversion issues
 * This prevents the date from shifting due to timezone differences
 */
export function formatDateForDisplay(dateString: string | null): string {
  if (!dateString) return '-';
  
  // Parse the date components directly from the string to avoid timezone issues
  const parts = dateString.split('-');
  if (parts.length !== 3) return dateString;
  
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  
  if (isNaN(year) || isNaN(month) || isNaN(day)) return dateString;
  
  // Format as DD/MM/YYYY (Ecuador format)
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}
