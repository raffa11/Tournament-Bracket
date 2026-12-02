import { AlertTriangle, Award, Check, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { BracketMatch } from '../types/tournament';
import type { MatchResultConfirmationInput } from '../utils/bracket';

interface MatchResultModalProps {
  match: BracketMatch;
  initialMode?: 'score' | 'walkover';
  saving: boolean;
  downstreamHasResult?: boolean;
  onClose: () => void;
  onConfirm: (input: MatchResultConfirmationInput) => Promise<void> | void;
  onRevert?: (matchId: string) => Promise<void> | void;
}

export function MatchResultModal({
  match,
  initialMode,
  saving,
  downstreamHasResult = false,
  onClose,
  onConfirm,
  onRevert,
}: MatchResultModalProps) {
  const isCorrection = match.status === 'Completed';
  const defaultIsWo =
    initialMode === 'walkover' ? true : initialMode === 'score' ? false : Boolean(match.isWalkover);

  const [mode, setMode] = useState<'score' | 'walkover'>(defaultIsWo ? 'walkover' : 'score');
  const [scoreAInput, setScoreAInput] = useState<string>(
    match.scoreA !== null ? String(match.scoreA) : '0'
  );
  const [scoreBInput, setScoreBInput] = useState<string>(
    match.scoreB !== null ? String(match.scoreB) : '0'
  );
  const [penaltyAInput, setPenaltyAInput] = useState<string>(
    match.penaltyA !== null && match.penaltyA !== undefined ? String(match.penaltyA) : ''
  );
  const [penaltyBInput, setPenaltyBInput] = useState<string>(
    match.penaltyB !== null && match.penaltyB !== undefined ? String(match.penaltyB) : ''
  );
  const [woWinnerSide, setWoWinnerSide] = useState<'A' | 'B'>(() => {
    if (match.winnerId && match.winnerId === match.playerB.participantId) return 'B';
    return 'A';
  });
  const [notes, setNotes] = useState<string>(match.resultNotes || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const matchLabel =
    match.matchCode || `M-${String(match.matchNumber).padStart(2, '0')}`;

  const parsedA = Number(scoreAInput);
  const parsedB = Number(scoreBInput);
  const parsedPenA = penaltyAInput.trim() === '' ? null : Number(penaltyAInput);
  const parsedPenB = penaltyBInput.trim() === '' ? null : Number(penaltyBInput);

  const scoresAreValidInts =
    scoreAInput.trim() !== '' &&
    scoreBInput.trim() !== '' &&
    Number.isInteger(parsedA) &&
    parsedA >= 0 &&
    Number.isInteger(parsedB) &&
    parsedB >= 0;

  const isTied = scoresAreValidInts && parsedA === parsedB;

  const previewWinnerSide: 'A' | 'B' | null =
    mode === 'walkover'
      ? woWinnerSide
      : !scoresAreValidInts
        ? null
        : parsedA > parsedB
          ? 'A'
          : parsedB > parsedA
            ? 'B'
            : parsedPenA !== null &&
                parsedPenB !== null &&
                Number.isInteger(parsedPenA) &&
                parsedPenA >= 0 &&
                Number.isInteger(parsedPenB) &&
                parsedPenB >= 0 &&
                parsedPenA !== parsedPenB
              ? parsedPenA > parsedPenB
                ? 'A'
                : 'B'
              : null;

  const previewWinnerName =
    previewWinnerSide === 'A'
      ? match.playerA.displayName
      : previewWinnerSide === 'B'
        ? match.playerB.displayName
        : null;
  const previewLoserName =
    previewWinnerSide === 'A'
      ? match.playerB.displayName
      : previewWinnerSide === 'B'
        ? match.playerA.displayName
        : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (mode === 'walkover') {
      setError(null);
      await onConfirm({
        matchId: match.id,
        scoreA: woWinnerSide === 'A' ? 3 : 0,
        scoreB: woWinnerSide === 'B' ? 3 : 0,
        isWalkover: true,
        walkoverWinnerSide: woWinnerSide,
        notes: notes.trim() || `Kemenangan Walkover untuk ${previewWinnerName}`,
      });
      return;
    }

    if (!scoresAreValidInts) {
      setError('Masukkan skor angka bulat 0 atau lebih untuk kedua pemain.');
      return;
    }

    if (parsedA === parsedB) {
      if (
        parsedPenA === null ||
        parsedPenB === null ||
        !Number.isInteger(parsedPenA) ||
        parsedPenA < 0 ||
        !Number.isInteger(parsedPenB) ||
        parsedPenB < 0 ||
        parsedPenA === parsedPenB
      ) {
        setError(
          'Karena skor imbang, masukkan skor adu penalti dengan pemenang yang jelas.'
        );
        return;
      }
    }

    setError(null);
    await onConfirm({
      matchId: match.id,
      scoreA: parsedA,
      scoreB: parsedB,
      penaltyA: parsedA === parsedB ? parsedPenA : null,
      penaltyB: parsedA === parsedB ? parsedPenB : null,
      isWalkover: false,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-result-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F1115]/60 p-4 backdrop-blur-xs sm:items-center"
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#DDD9CE] bg-white p-6 text-[#0F1115] shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DDD9CE] pb-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-[#DC2626]">
              {match.roundName.toUpperCase()} · {matchLabel}
            </p>
            <h3
              id="match-result-modal-title"
              className="font-display mt-1 text-2xl font-bold text-[#0F1115] uppercase"
            >
              {isCorrection ? 'Koreksi Hasil Pertandingan' : 'Input & Konfirmasi Hasil'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup dialog hasil pertandingan"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div
          role="group"
          aria-label="Metode penentuan hasil"
          className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-1"
        >
          <button
            type="button"
            onClick={() => {
              setMode('score');
              setError(null);
            }}
            className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'score'
                ? 'bg-[#DC2626] text-white'
                : 'text-[#525866] hover:text-[#0F1115]'
            }`}
          >
            Skor Normal / Penalti
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('walkover');
              setError(null);
            }}
            className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'walkover'
                ? 'bg-[#DC2626] text-white'
                : 'text-[#525866] hover:text-[#0F1115]'
            }`}
          >
            Walkover (WO)
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {mode === 'score' ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-3.5">
                  <p className="text-[11px] font-bold tracking-wider text-[#525866]">
                    PEMAIN A
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold text-[#0F1115]">
                    {match.playerA.displayName}
                  </p>
                  <p className="truncate text-xs text-[#525866]">
                    {match.playerA.efootballUsername}
                  </p>
                  <label htmlFor="res-score-a" className="mt-3 block text-xs font-medium text-[#525866]">
                    Skor Akhir A
                  </label>
                  <input
                    id="res-score-a"
                    type="number"
                    min={0}
                    step={1}
                    value={scoreAInput}
                    onChange={(e) => {
                      setScoreAInput(e.target.value);
                      setError(null);
                    }}
                    className="font-mono-tabular mt-1 w-full rounded-lg border border-[#DDD9CE] bg-white px-3 py-2 text-lg font-bold text-[#0F1115] focus:border-[#0F1115] focus:outline-none"
                  />
                </div>

                <div className="rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-3.5">
                  <p className="text-[11px] font-bold tracking-wider text-[#525866]">
                    PEMAIN B
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold text-[#0F1115]">
                    {match.playerB.displayName}
                  </p>
                  <p className="truncate text-xs text-[#525866]">
                    {match.playerB.efootballUsername}
                  </p>
                  <label htmlFor="res-score-b" className="mt-3 block text-xs font-medium text-[#525866]">
                    Skor Akhir B
                  </label>
                  <input
                    id="res-score-b"
                    type="number"
                    min={0}
                    step={1}
                    value={scoreBInput}
                    onChange={(e) => {
                      setScoreBInput(e.target.value);
                      setError(null);
                    }}
                    className="font-mono-tabular mt-1 w-full rounded-lg border border-[#DDD9CE] bg-white px-3 py-2 text-lg font-bold text-[#0F1115] focus:border-[#0F1115] focus:outline-none"
                  />
                </div>
              </div>

              {isTied && (
                <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7] p-4">
                  <p className="text-xs font-bold tracking-wider text-[#92400E]">
                    SKOR IMBANG — ADU PENALTI (WAJIB)
                  </p>
                  <p className="mt-0.5 text-xs text-[#92400E]">
                    Format sistem gugur memerlukan pemenang. Masukkan skor adu penalti.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="res-pen-a" className="block text-xs font-semibold text-[#0F1115]">
                        Penalti {match.playerA.displayName}
                      </label>
                      <input
                        id="res-pen-a"
                        type="number"
                        min={0}
                        step={1}
                        value={penaltyAInput}
                        onChange={(e) => {
                          setPenaltyAInput(e.target.value);
                          setError(null);
                        }}
                        placeholder="0"
                        className="font-mono-tabular mt-1 w-full rounded-lg border border-[#DDD9CE] bg-white px-3 py-2 text-base font-bold text-[#0F1115] focus:border-[#0F1115] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="res-pen-b" className="block text-xs font-semibold text-[#0F1115]">
                        Penalti {match.playerB.displayName}
                      </label>
                      <input
                        id="res-pen-b"
                        type="number"
                        min={0}
                        step={1}
                        value={penaltyBInput}
                        onChange={(e) => {
                          setPenaltyBInput(e.target.value);
                          setError(null);
                        }}
                        placeholder="0"
                        className="font-mono-tabular mt-1 w-full rounded-lg border border-[#DDD9CE] bg-white px-3 py-2 text-base font-bold text-[#0F1115] focus:border-[#0F1115] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] p-4">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                <p className="text-xs leading-relaxed text-[#525866]">
                  Pilih pemain yang dinyatakan menang <strong className="text-[#0F1115]">Walkover (WO)</strong>{' '}
                  dengan skor resmi <span className="font-mono-tabular font-bold text-[#DC2626]">3 - 0</span>.
                  Lawan otomatis tereliminasi dari turnamen.
                </p>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setWoWinnerSide('A')}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    woWinnerSide === 'A'
                      ? 'border-[#15803D] bg-[#ECFDF3]'
                      : 'border-[#DDD9CE] bg-white hover:border-[#0F1115]'
                  }`}
                >
                  <p className="text-[11px] font-bold text-[#15803D]">MENANG WO (3 - 0)</p>
                  <p className="mt-1 truncate text-sm font-semibold text-[#0F1115]">
                    {match.playerA.displayName}
                  </p>
                  <p className="truncate text-xs text-[#525866]">
                    {match.playerB.displayName} Gugur
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setWoWinnerSide('B')}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    woWinnerSide === 'B'
                      ? 'border-[#15803D] bg-[#ECFDF3]'
                      : 'border-[#DDD9CE] bg-white hover:border-[#0F1115]'
                  }`}
                >
                  <p className="text-[11px] font-bold text-[#15803D]">MENANG WO (0 - 3)</p>
                  <p className="mt-1 truncate text-sm font-semibold text-[#0F1115]">
                    {match.playerB.displayName}
                  </p>
                  <p className="truncate text-xs text-[#525866]">
                    {match.playerA.displayName} Gugur
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label htmlFor="res-notes" className="block text-xs font-semibold text-[#0F1115]">
              Catatan Admin / Wasit (Opsional)
            </label>
            <input
              id="res-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'walkover'
                  ? 'Contoh: Lawan tidak hadir melewati batas 5 menit'
                  : 'Contoh: Terverifikasi lewat screenshot skor akhir'
              }
              className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-3 py-2 text-xs text-[#0F1115] placeholder-[#525866]/60 focus:border-[#0F1115] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Progression Preview */}
          {previewWinnerName && previewLoserName && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#15803D]/40 bg-[#ECFDF3] p-3.5 text-xs">
              <Award className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
              <div className="space-y-0.5">
                <p className="text-[#0F1115]">
                  Pemenang melaju:{' '}
                  <strong className="text-[#15803D]">{previewWinnerName}</strong>
                  {match.nextMatchId ? ' (otomatis masuk babak berikutnya)' : ' (Juara Turnamen)'}
                </p>
                <p className="text-[#525866]">
                  Tereliminasi: <span className="font-semibold text-[#0F1115]">{previewLoserName}</span>
                </p>
              </div>
            </div>
          )}

          {isCorrection && downstreamHasResult && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#F59E0B]/40 bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Pertandingan lanjutan di babak berikutnya sudah memiliki hasil. Jika
                koreksi ini mengubah pemenang, hasil laga lanjutan tersebut akan direset
                otomatis agar bracket tetap konsisten.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#DDD9CE] pt-4">
          {isCorrection && onRevert ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => onRevert(match.id)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-[#991B1B] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Batalkan Hasil</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-10 rounded-lg border border-[#DDD9CE] bg-[#F7F6F1] px-4 py-2 text-xs font-semibold text-[#525866] hover:border-[#0F1115] hover:text-[#0F1115] disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>
                {saving
                  ? 'Menyimpan...'
                  : isCorrection
                    ? 'Simpan Koreksi Hasil'
                    : 'Konfirmasi Hasil'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
