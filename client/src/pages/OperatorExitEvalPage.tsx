import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { ApiError, PublicEventInfo, publicFetch } from '../api/client';
import { mapApiErrorToIndonesian } from '../lib/helpers';

const NIK_STORAGE_KEY = 'ikpp_operator_nik';

const L1_QUESTIONS = [
  '1. Relevansi materi dengan pekerjaan sehari-hari',
  '2. Penguasaan materi dan cara penyampaian instruktur',
  '3. Kejelasan modul / SOP dan contoh praktik',
  '4. Fasilitas ruang dan alat praktik pelatihan',
  '5. Manfaat pelatihan untuk keselamatan dan produktivitas',
];

const LIKERT_LABELS: Record<number, string> = {
  1: 'Sangat Buruk',
  2: 'Buruk',
  3: 'Cukup',
  4: 'Baik',
  5: 'Sangat Baik',
};

export function OperatorExitEvalPage() {
  const params = useParams<{ eventId?: string }>();
  const [searchParams] = useSearchParams();
  const eventId = Number(params.eventId || searchParams.get('event_id') || searchParams.get('eventId') || 0);
  const token = searchParams.get('token') || '';

  const [eventInfo, setEventInfo] = useState<PublicEventInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);

  const [nik, setNik] = useState<string>(() => {
    try {
      return sessionStorage.getItem(NIK_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [l1Scores, setL1Scores] = useState<Array<number | null>>([null, null, null, null, null]);
  const [l2Post, setL2Post] = useState<string>('');
  const [l2Pre, setL2Pre] = useState<string>('');
  const [missingIndex, setMissingIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    score_l1_reaction: number;
    l2_post_score: number;
    l2_result: 'PASS' | 'REMEDIAL';
    tei_provisional: number;
  } | null>(null);

  useEffect(() => {
    if (!eventId) {
      setInfoError('Training tidak ditemukan / sudah ditutup. Hubungi koordinator.');
      setLoadingInfo(false);
      return;
    }
    publicFetch<PublicEventInfo>(`/api/public/event-info/${eventId}`)
      .then((info) => {
        setEventInfo(info);
        setInfoError(null);
      })
      .catch(() => setInfoError('Training tidak ditemukan / sudah ditutup. Hubungi koordinator.'))
      .finally(() => setLoadingInfo(false));
  }, [eventId]);

  const answeredCount = l1Scores.filter((v) => v !== null).length;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || result) return;
    setError(null);
    setMissingIndex(null);

    const trimmedNik = nik.trim().toUpperCase();
    if (!trimmedNik) {
      setError('Masukkan Nomor Induk Karyawan (NIK).');
      return;
    }
    const firstMissing = l1Scores.findIndex((v) => v === null);
    if (firstMissing !== -1) {
      setMissingIndex(firstMissing);
      setError(`Harap isi penilaian L1 nomor ${firstMissing + 1} sebelum mengirim.`);
      document.getElementById(`l1-q-${firstMissing}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const postNum = Number(l2Post);
    if (l2Post.trim() === '' || Number.isNaN(postNum) || postNum < 0 || postNum > 100) {
      setError('Masukkan nilai Post-Test L2 antara 0 hingga 100.');
      return;
    }
    const preNum = l2Pre.trim() === '' ? undefined : Number(l2Pre);

    try {
      sessionStorage.setItem(NIK_STORAGE_KEY, trimmedNik);
    } catch {
      // ignore
    }

    setSubmitting(true);
    try {
      const res = await publicFetch<{
        ok: boolean;
        score_l1_reaction: number;
        l2_post_score: number;
        l2_result: 'PASS' | 'REMEDIAL';
        tei_provisional: number;
      }>('/api/public/exit-eval', {
        method: 'POST',
        body: JSON.stringify({
          event_id: eventId,
          token,
          nik: trimmedNik,
          l1_scores: l1Scores as number[],
          l2_post_score: postNum,
          ...(preNum !== undefined && !Number.isNaN(preNum) ? { l2_pre_score: preNum } : {}),
        }),
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(mapApiErrorToIndonesian(err.code, err.message));
      } else {
        setError('Koneksi gagal, coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] px-4 py-5 text-[#0F172A]">
      <div className="mx-auto w-full max-w-md space-y-4">
        <header className="rounded-lg border border-slate-300 bg-[#334155] p-4 text-[#FFFFFF]">
          <div className="font-mono text-xs text-[#F1F5F9]/80">PT. IKPP Tbk. &middot; EVALUASI AKHIR</div>
          <h1 className="mt-1 text-lg font-semibold">Reaksi L1 &amp; Post-Test L2</h1>
        </header>

        {loadingInfo && (
          <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-6 text-center text-[#334155]">
            Memuat informasi pelatihan...
          </div>
        )}

        {!loadingInfo && infoError && (
          <div className="rounded-lg border border-[#7A1C24] bg-[#7A1C24] p-6 text-[#FFFFFF]">
            <div className="flex items-start gap-3">
              <XCircle size={24} strokeWidth={1.5} className="shrink-0" />
              <span>{infoError}</span>
            </div>
          </div>
        )}

        {!loadingInfo && eventInfo && (
          <>
            <section className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
              <div className="font-mono text-xs font-medium text-[#334155] tabular-nums">
                {eventInfo.event_code} &middot; {eventInfo.target_section}
              </div>
              <h2 className="mt-1 break-words text-base font-semibold text-[#0F172A]">
                {eventInfo.training_title}
              </h2>
            </section>

            {result ? (
              <div
                className={`rounded-lg border p-6 text-[#FFFFFF] ${
                  result.l2_result === 'PASS'
                    ? 'border-[#2E6F40] bg-[#2E6F40]'
                    : 'border-[#7A1C24] bg-[#7A1C24]'
                }`}
              >
                <div className="flex flex-col items-center text-center">
                  <CheckCircle2 size={44} strokeWidth={1.5} />
                  <h3 className="mt-3 text-xl font-semibold">
                    Terima kasih, jawaban tersimpan
                  </h3>
                  <div className="mt-3 rounded-md bg-[#FFFFFF] px-4 py-2 text-lg font-semibold text-[#0F172A] tabular-nums">
                    Hasil L2: {result.l2_result === 'PASS' ? 'Lulus' : 'Remedial'} ({result.l2_post_score})
                  </div>
                  <div className="mt-3 flex gap-4 font-mono text-sm tabular-nums">
                    <span>L1: {result.score_l1_reaction}</span>
                    <span>TEI Prov: {result.tei_provisional}</span>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
                  <label htmlFor="exit-nik" className="mb-2 block text-base font-medium text-[#0F172A]">
                    Nomor Induk Karyawan (NIK) *
                  </label>
                  <input
                    id="exit-nik"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={nik}
                    onChange={(e) => setNik(e.target.value)}
                    placeholder="Contoh: IKPP-4001"
                    className="min-h-[56px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-3 font-mono text-2xl text-[#0F172A] tabular-nums"
                  />
                </div>

                <div className="space-y-3 rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[#0F172A]">Evaluasi Reaksi (L1)</h3>
                    <span className="font-mono text-xs text-[#334155] tabular-nums">
                      Terjawab {answeredCount} dari 5
                    </span>
                  </div>

                  {L1_QUESTIONS.map((q, idx) => (
                    <div
                      key={q}
                      id={`l1-q-${idx}`}
                      className={`rounded-md border p-3 ${
                        missingIndex === idx ? 'border-2 border-[#7A1C24]' : 'border-slate-300 bg-[#F1F5F9]'
                      }`}
                    >
                      <div className="mb-2 text-sm font-medium text-[#0F172A]">{q}</div>
                      <div className="grid grid-cols-5 gap-2">
                        {[1, 2, 3, 4, 5].map((val) => {
                          const selected = l1Scores[idx] === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                setL1Scores((prev) => {
                                  const next = [...prev];
                                  next[idx] = val;
                                  return next;
                                });
                                if (missingIndex === idx) setMissingIndex(null);
                              }}
                              aria-label={`${q} - ${LIKERT_LABELS[val]}`}
                              className={`flex min-h-[56px] flex-col items-center justify-center rounded-md border text-center transition-colors ${
                                selected
                                  ? 'border-[#2E6F40] bg-[#2E6F40] text-[#FFFFFF]'
                                  : 'border-slate-300 bg-[#FFFFFF] text-[#0F172A]'
                              }`}
                            >
                              <span className="font-mono text-lg font-semibold tabular-nums">{val}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-[#334155]">
                        <span>1 = Sangat Buruk</span>
                        <span>5 = Sangat Baik</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
                  <h3 className="text-base font-semibold text-[#0F172A]">Nilai Pemahaman (L2 Post-Test)</h3>
                  <div>
                    <label htmlFor="l2-post" className="mb-1 block text-sm font-medium text-[#0F172A]">
                      Nilai Post-Test (0–100, Lulus minimal 70) *
                    </label>
                    <input
                      id="l2-post"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100}
                      required
                      value={l2Post}
                      onChange={(e) => setL2Post(e.target.value)}
                      className="min-h-[56px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-3 font-mono text-xl text-[#0F172A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="l2-pre" className="mb-1 block text-sm font-medium text-[#334155]">
                      Nilai Pre-Test (opsional, 0–100)
                    </label>
                    <input
                      id="l2-pre"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100}
                      value={l2Pre}
                      onChange={(e) => setL2Pre(e.target.value)}
                      className="min-h-[48px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 font-mono text-lg text-[#0F172A] tabular-nums"
                    />
                  </div>
                </div>

                {error && (
                  <div className="rounded-md border border-[#7A1C24] bg-[#FFFFFF] p-4 text-sm font-medium text-[#7A1C24]">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[56px] w-full rounded-md bg-[#2E6F40] px-4 py-3 text-xl font-semibold text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Mengirim...' : 'Kirim Evaluasi Akhir'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
