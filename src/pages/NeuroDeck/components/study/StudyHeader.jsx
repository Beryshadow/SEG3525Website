import React from 'react';

export const StudyHeader = ({
  question,
  currentIndex,
  totalCards,
  onNavigate,
  t,
  tempSimScore,
  evalMethod,
  feedback,
  phase,
  focusMode,
  setFocusMode
}) => {
  return (
    <div className="w-full flex flex-col gap-2 mb-3 sm:mb-6">
      {/* Navigation & Score Info Bar */}
      <div className="flex justify-between items-center w-full text-[var(--text-muted)] font-bold text-[10px] sm:text-sm tracking-wider uppercase">
        <button 
          onClick={() => onNavigate(-1)} 
          className="hover:text-[var(--accent)] transition-colors flex items-center py-1 px-1.5 sm:px-2 rounded-lg neu-btn"
        >
          <i className="fas fa-chevron-left mr-1 sm:mr-2"></i> 
          <span>{t.prevCard || "Prev"}</span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap justify-center">
          <span
            className="font-mono text-xs sm:text-sm text-[var(--text-main)] font-extrabold cursor-help underline decoration-dotted decoration-[var(--text-muted)]/50 underline-offset-4"
            title={t.counterTooltip || "Position shifts after each answer because spaced repetition reorders the queue."}
          >
            {currentIndex + 1}/{totalCards}
          </span>

          <span className="px-2 py-0.5 rounded-full neu-pressed text-[var(--text-main)] text-[9px] sm:text-xs font-bold">
            {t.mastery || "Mastery:"} {question.attempts > 0 ? `${question.score}/10` : (t.newStatus || "New")}
          </span>

          {(feedback || phase === "success") && evalMethod === "text" && phase !== "mcq" && (
            <span className={`px-2 py-0.5 rounded-full text-[9px] sm:text-xs font-bold ${
              phase === "success" 
                ? "text-green-500 bg-green-500/10 border border-green-500/20"
                : feedback?.type === "close" 
                  ? "text-blue-500 bg-blue-500/10 border border-blue-500/20"
                  : "text-red-500 bg-red-500/10 border border-red-500/20"
            }`}>
              {t.match || "Match:"} {tempSimScore.toFixed(1)}/10
            </span>
          )}

          {question.isMastered && (
            <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-500 text-[9px] font-black tracking-widest border border-purple-500/30">
              {t.mastered || "MASTERED"}
            </span>
          )}
        </div>

        <button 
          onClick={() => onNavigate(1)} 
          className="hover:text-[var(--accent)] transition-colors flex items-center py-1 px-1.5 sm:px-2 rounded-lg neu-btn"
          title={t.nextCardTooltip || "Move to the next card without changing its score or mastery."}
        >
          <span>{t.nextCard || "Next"}</span> 
          <i className="fas fa-chevron-right ml-1 sm:ml-2"></i>
        </button>
      </div>

      {/* Focus Mode Banner */}
      {focusMode?.active && (
        <div className="w-full flex items-center justify-between gap-2 neu-pressed px-3 py-2 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[var(--accent)] rounded-xl border border-red-500/30 bg-red-500/5">
          <div className="flex items-center text-left min-w-0">
            <i className="fas fa-bullseye mr-2 animate-pulse text-xs sm:text-base shrink-0"></i> 
            <span className="truncate">
              {t.focusModeActive || "Focus Mode"} (
              {focusMode.mode === 'ids'
                ? `${t.focusModeSearchLabel || "Search"}: ${focusMode.cardIds?.length || 0}`
                : focusMode.mode === 'topN' 
                  ? `${t.topNMode || "Top N"}: ${focusMode.topN}` 
                  : (focusMode.threshold > 1.0 
                      ? (t.onlyThisCard || 'Single Card') 
                      : (focusMode.threshold <= -1.0 
                          ? (t.allCards || 'All Cards') 
                          : `${t.thresholdMode || 'Threshold'}: ${focusMode.threshold.toFixed(2)}`))}
              )
            </span>
          </div>
          <button 
            onClick={() => setFocusMode({ ...focusMode, active: false })}
            className="bg-red-600 hover:bg-red-500 text-white font-black px-3 py-1.5 rounded-lg transition-colors ml-2 whitespace-nowrap shadow-sm text-[10px] sm:text-xs tracking-wider cursor-pointer"
          >
            <i className="fas fa-times-circle mr-1.5"></i>
            {t.exitFocusMode || "Exit focus mode"}
          </button>
        </div>
      )}
    </div>
  );
};
