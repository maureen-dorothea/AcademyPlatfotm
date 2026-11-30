export const MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export function formatDateId(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS_ID[d.getMonth()] ?? '';
  const yr = d.getFullYear();
  return `${day} ${mon} ${yr}`;
}

export function formatTimeWib(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

export function formatDateTimeWib(iso: string | null | undefined): string {
  if (!iso) return '-';
  return `${formatDateId(iso)} ${formatTimeWib(iso)}`;
}

export function formatIdr(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return 'Rp 0';
  const rounded = Math.round(amount);
  const formatted = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp ${formatted}`;
}

export function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return '00:00';
  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isAtcCompetent(theory: number, practical: number): boolean {
  return theory >= 70 && practical >= 70;
}

export function roleLabelId(role: string): string {
  switch (role) {
    case 'superadmin':
      return 'Superadmin';
    case 'seksi_admin':
      return 'Admin Seksi';
    case 'instructor':
      return 'Instruktur';
    case 'ka_seksi':
      return 'Ka Seksi';
    default:
      return role;
  }
}

export function mapApiErrorToIndonesian(code?: string, fallbackMessage?: string): string {
  switch (code) {
    case 'INVALID_CREDENTIALS':
      return 'NIK atau kata sandi salah';
    case 'UNAUTHORIZED':
    case 'INVALID_TOKEN':
      return 'Sesi berakhir. Silakan masuk kembali';
    case 'ACCOUNT_INACTIVE':
      return 'Akun tidak aktif. Hubungi HR Admin';
    case 'PASSWORD_CHANGE_REQUIRED':
      return 'Anda wajib mengganti kata sandi awal sebelum melanjutkan';
    case 'FORBIDDEN_ROLE':
      return 'Anda tidak memiliki hak akses untuk tindakan ini';
    case 'FORBIDDEN_CROSS_SECTION':
      return 'Akses ditolak untuk seksi lain';
    case 'VALIDATION_ERROR':
      return 'Data yang dimasukkan tidak valid. Periksa kembali kolom isian';
    case 'INVALID_CURRENT_PASSWORD':
      return 'Kata sandi saat ini tidak sesuai';
    case 'USER_ALREADY_EXISTS':
      return 'Pengguna dengan NIK tersebut sudah terdaftar';
    case 'EMPLOYEE_NOT_FOUND':
      return 'NIK karyawan tidak ditemukan di data master';
    case 'EVENT_NOT_FOUND':
      return 'Training tidak ditemukan atau sudah ditutup';
    case 'ALREADY_ENROLLED':
      return 'Karyawan sudah terdaftar pada sesi ini';
    case 'UNKNOWN_RFID_CARD':
      return 'Kartu RFID tidak terdaftar. Lapor ke instruktur';
    case 'ALREADY_CHECKED_IN':
      return 'Anda sudah melakukan absensi pada sesi ini';
    case 'QR_NOT_YET_ACTIVE':
      return 'QR Absensi belum dibuka. Tunggu 10 menit setelah training dimulai';
    case 'INVALID_QR_TOKEN':
      return 'Token QR tidak valid atau sudah kedaluwarsa';
    case 'EVENT_NOT_STARTED':
      return 'Training belum dimulai oleh instruktur';
    case 'ATTENDANCE_REQUIRED':
      return 'Absensi kehadiran diperlukan sebelum mengisi evaluasi akhir';
    case 'L3_NOT_REQUIRED_FOR_EVENT':
      return 'Evaluasi L3 60-hari tidak diwajibkan untuk sesi ini';
    case 'EXIT_EVAL_REQUIRED':
      return 'Peserta belum menyelesaikan evaluasi akhir (L1 & L2)';
    case 'INSTRUCTOR_NOT_FOUND':
      return 'NIK instruktur tidak ditemukan';
    case 'INVALID_DELEGATION_WINDOW':
      return 'Rentang tanggal delegasi tidak valid';
    case 'EMPTY_IMPORT':
      return 'File impor kosong atau format kolom tidak dikenali';
    default:
      return fallbackMessage || 'Terjadi kesalahan saat memproses permintaan';
  }
}
