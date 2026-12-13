import React from 'react';
import { LightbulbIcon, SparklesIcon, XIcon, PlayIcon } from '../Icons';
import { detectLanguageFRorEN } from '../../hooks/useAIEvaluation';

export const TextInputPhase = ({
  userInput,
  setUserInput,
  phase,
  handleEvaluateInput,
  feedback,
  setFeedback,
  modelStatus,
  modelError,
  progressPercent,
  hintText,
  handleShowHint,
  onSwitchToMCQ,
  onNextCard,
  handleOverrideAI,
  question,
  debugData,
  t
}) => {
  const detectedLang = detectLanguageFRorEN(question?.question) || 'EN';
  const dynamicPlaceholder = detectedLang === 'FR' 
    ? "Tapez votre réponse en français... (Entrée pour valider)" 
    : "Type your answer in English... (Press Enter to submit)";

  return (
    <div className="space-y-3 sm:space-y-6">
      <div className="flex justify-between items-center px-1">
        <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-[var(--text-muted)] flex items-center gap-1.5">
          <i className="fas fa-keyboard text-[var(--accent)]"></i>
          {t.yourInput || "Your Answer"}
        </span>
        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20 shadow-xs">
          {detectedLang === 'FR' ? 'FRANÇAIS' : 'ENGLISH'}
        </span>
      </div>

      <textarea
        className={`neu-pressed w-full h-20 sm:h-40 p-2.5 sm:p-6 border-0 rounded-xl sm:rounded-2xl resize-none transition-all bg-transparent text-[var(--text-main)] outline-none font-medium leading-relaxed text-xs sm:text-base ${
          feedback && !feedback.overridden
            ? (feedback.type === "close" ? "shadow-[inset_0_0_15px_rgba(59,130,246,0.3)]" : "shadow-[inset_0_0_15px_rgba(239,68,68,0.3)]")
            : ""
        }`}
        placeholder={dynamicPlaceholder}
        value={userInput}
        onChange={(e) => {
          setUserInput(e.target.value);
          if (feedback && !feedback.overridden) setFeedback(null);
        }}
        disabled={phase === "evaluating"}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleEvaluateInput();
          }
        }}
      />

      <div className="flex justify-end">
        <button
          onClick={handleEvaluateInput}
          disabled={phase === "evaluating" || modelStatus !== "ready" || !userInput.trim()}
          className="neu-btn w-full sm:w-auto px-4 sm:px-10 py-2.5 sm:py-4 font-black uppercase tracking-widest text-[var(--accent)] flex items-center justify-center space-x-2 sm:space-x-3 disabled:opacity-50 text-xs sm:text-base rounded-xl sm:rounded-2xl"
        >
          {phase === "evaluating" ? (
            <>
              <i className="fas fa-circle-notch fa-spin"></i>
              <span>{t.analyzing}</span>
            </>
          ) : (
            <>
              <span>{feedback && !feedback.overridden ? t.submitRevision : t.submitAnswer}</span>
              <PlayIcon />
            </>
          )}
        </button>
      </div>

      {modelStatus === "loading" && (
        <div className="mt-3 sm:mt-6 neu-pressed p-3 sm:p-6 rounded-xl sm:rounded-2xl">
          <p className="text-[10px] sm:text-sm font-bold text-[var(--text-muted)] flex items-center mb-2 sm:mb-4 uppercase tracking-widest">
            <i className="fas fa-cloud-download-alt mr-2 sm:mr-3 text-[var(--accent)] animate-bounce"></i>
            {t.loadingEngine}
          </p>
          <div className="w-full bg-[var(--bg-main)] rounded-full h-2 shadow-inner">
            <div
              className="bg-[var(--accent)] h-2 rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            ></div>
          </div>
        </div>
      )}

      {modelStatus === "error" && (
        <div className="mt-3 sm:mt-6 p-3 sm:p-6 rounded-xl sm:rounded-2xl border-2 border-red-500/20 bg-red-500/5">
          <p className="text-[10px] sm:text-sm font-bold text-red-500 flex items-center mb-2 uppercase tracking-widest">
            <XIcon className="mr-2 sm:mr-3" />
            {t.aiError || "AI Engine Error"}
          </p>
          <p className="text-[10px] sm:text-xs text-[var(--text-muted)] font-mono overflow-auto whitespace-pre-wrap">
            {modelError}
          </p>
        </div>
      )}

      {feedback && phase === "input" && (
        <div className="mt-3 sm:mt-6 neu-pressed p-3 sm:p-6 rounded-xl sm:rounded-2xl animate-fade-in" style={{
          borderLeft: `4px solid ${feedback.type === "close" ? 'var(--color-info)' : 'var(--color-danger)'}`
        }}>
          <h3 className="font-black text-sm sm:text-lg flex items-center mb-1 sm:mb-2" style={{ color: feedback.type === "close" ? 'var(--color-info)' : 'var(--color-danger)' }}>
            {feedback.type === "close" ? <><LightbulbIcon className="mr-2" /> {t.conceptuallyClose}</> : feedback.type === "leaning_wrong" ? <><XIcon className="mr-2" /> {t.leaningWrong || "Leaning Wrong"}</> : <><XIcon className="mr-2" /> {t.notQuiteRight}</>}
          </h3>
          <p className="text-[10px] sm:text-sm font-medium text-[var(--text-muted)] mb-3 sm:mb-6 leading-relaxed">
            {feedback.customMessage 
              ? feedback.customMessage 
              : feedback.type === "leaning_wrong" 
                  ? `${t.leaningWrongFeedback || "Your answer is closer to an incorrect option:"} « ${feedback.wrongTarget} »` 
                  : feedback.type === "close" 
                      ? t.closeFeedback 
                      : t.wrongFeedback}
          </p>

          {feedback.hotColdScore !== undefined && (
            <div
              className="mb-4 bg-[var(--bg-main)] rounded-xl p-3 sm:p-4 border border-white/5 flex flex-col gap-2 relative overflow-hidden"
              title={t.gamificationTooltip || "Shows how close your answer is in meaning to the expected answer (Freezing = far, Warmer = closer, Boiling = very close)."}
            >
              <div className="flex justify-between items-center text-[10px] sm:text-xs font-black uppercase tracking-widest text-[var(--text-muted)]">
                 <span className="flex items-center gap-1.5 cursor-help">
                   {t.semanticGamification || "Semantic Gamification (Beta)"}
                   <i className="fas fa-question-circle opacity-70" aria-hidden="true"></i>
                 </span>
                 <span
                   className="cursor-help"
                   style={{ color: feedback.hotColdScore > 0.7 ? 'var(--color-danger)' : feedback.hotColdScore > 0.4 ? 'var(--color-warning)' : 'var(--color-info)' }}
                 >
                    {feedback.hotColdScore > 0.7 ? (t.boilingHot || "Boiling Hot! 🔥") : feedback.hotColdScore > 0.4 ? (t.gettingWarmer || "Getting Warmer ☀️") : (t.freezingCold || "Freezing Cold 🧊")}
                 </span>
              </div>
              <div className="w-full bg-white/5 rounded-full h-3 shadow-inner relative overflow-hidden">
                 <div 
                   className="h-full transition-all duration-700 ease-out absolute left-0 top-0 rounded-full" 
                   style={{ 
                      width: `${Math.max(5, Math.min(100, feedback.hotColdScore * 100))}%`,
                      background: feedback.hotColdScore > 0.7 ? 'var(--color-danger)' : feedback.hotColdScore > 0.4 ? 'var(--color-warning)' : 'var(--color-info)'
                   }}
                 />
              </div>
            </div>
          )}

          {hintText ? (
            <div className="mb-3 sm:mb-6 neu-flat p-3 sm:p-5 rounded-lg sm:rounded-xl text-[10px] sm:text-sm font-mono text-[var(--text-main)]">
              <span className="font-black text-[var(--accent)] mr-2 sm:mr-3 uppercase tracking-widest block sm:inline mb-1 sm:mb-0">
                {userInput && userInput.trim()
                  ? (t.hintTiedPrefix || 'For your answer "{input}" — hint:').replace('{input}', userInput.trim().slice(0, 40))
                  : t.aiHintLabel}
              </span>
              {hintText}
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
              {question.hint && (
                <button
                  onClick={handleShowHint}
                  className="neu-btn flex-1 py-2 sm:py-4 px-3 sm:px-6 font-bold uppercase tracking-wider flex items-center justify-center text-[var(--accent)] text-[10px] sm:text-sm rounded-lg sm:rounded-2xl"
                >
                  <SparklesIcon className="mr-2 sm:mr-3" />
                  <span>{t.getAiHint}</span>
                </button>
              )}
              <button
                onClick={onSwitchToMCQ}
                className="neu-btn flex-1 py-2 sm:py-4 px-3 sm:px-6 font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] sm:text-sm rounded-lg sm:rounded-2xl"
              >
                {t.showChoices}
              </button>
            </div>
          )}
          {hintText && (
            <button
              onClick={onSwitchToMCQ}
              className="neu-btn w-full py-2 sm:py-4 px-3 sm:px-6 mt-2 sm:mt-4 font-bold uppercase tracking-wider text-[var(--text-muted)] text-[10px] sm:text-sm rounded-lg sm:rounded-2xl"
            >
              {t.showMultipleChoice}
            </button>
          )}

          <div className="mt-3 sm:mt-6 pt-3 sm:pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            {!feedback.overridden && (
              <button
                onClick={handleOverrideAI}
                className="neu-btn px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm text-emerald-400 hover:text-emerald-300 font-black transition-colors uppercase tracking-wider rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center gap-2 cursor-pointer"
              >
                <i className="fas fa-thumbs-up text-xs"></i>
                <span>{t.iWasRight || "I was right (Override AI)"}</span>
              </button>
            )}
            {onNextCard && (
              <button
                onClick={onNextCard}
                className="neu-btn px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm text-[var(--accent)] font-bold uppercase tracking-wider rounded-xl ml-auto flex items-center gap-2 cursor-pointer"
              >
                <span>{t.nextQuestionFailBtn || t.nextQuestion || "Next Question"}</span>
                <i className="fas fa-chevron-right text-xs"></i>
              </button>
            )}
          </div>
        </div>
      )}
      {debugData && (typeof localStorage !== 'undefined' && localStorage.getItem('neurodeck-debug') === 'true') && (
        <DebugPanel debugData={debugData} />
      )}
    </div>
  );
};

const DebugPanel = ({ debugData }) => {
  const [expanded, setExpanded] = React.useState(false);
  const d = debugData;
  
  const rows = [
    ['Status', d.scoringBranch, d.scoringBranch === 'HIT_ALL' ? '#22c55e' : d.scoringBranch === 'PARTIAL' ? '#3b82f6' : '#ef4444'],
    ['Hits', `${d.hits} / ${d.validTruthsLength}`],
    ['──── STANCE ────', '', '#a855f7'],
    ['inputStance', d.inputStance || 'null'],
    ['truthStance', d.truthStance || 'null'],
    ['isSameStance', String(d.isSameStance), d.isSameStance ? '#22c55e' : '#ef4444'],
    ['──── NLI ────', '', '#a855f7'],
    ['avgEntailment', d.avgEntailment],
    ['effectiveTruthScore', d.effectiveTruthScore, d.effectiveTruthScore >= 0.85 ? '#22c55e' : d.effectiveTruthScore >= 0.5 ? '#eab308' : '#ef4444'],
    ['maxDistractorScore', d.maxDistractorScore, d.maxDistractorScore > d.effectiveTruthScore ? '#ef4444' : '#22c55e'],
    ['closestIncorrect', d.closestIncorrectText ? (d.closestIncorrectText.length > 40 ? d.closestIncorrectText.slice(0, 40) + '…' : d.closestIncorrectText) : 'none'],
    ['isStrongContradiction', String(d.isStrongContradiction), d.isStrongContradiction ? '#ef4444' : '#22c55e'],
    ['──── EMBEDDINGS ────', '', '#a855f7'],
    ['maxEmbeddingSim', d.maxEmbeddingSim],
    ['effectiveSim', d.effectiveSim],
    ['maxTokenOverlap', d.maxTokenOverlap],
    ['──── RESCUE ────', '', '#a855f7'],
    ['hasHighSemanticEq', String(d.hasHighSemanticEquivalence), d.hasHighSemanticEquivalence ? '#22c55e' : '#ef4444'],
    ['allowRescue', String(d.allowRescue), d.allowRescue ? '#22c55e' : '#ef4444'],
    ['──── CONFIG ────', '', '#a855f7'],
    ['detectedLang', d.detectedLang],
    ['leniencyBias', d.leniencyBias],
    ['correctAnswers', d.correctAnswersReceived?.length ? `[${d.correctAnswersReceived.length}] ${(d.correctAnswersReceived[0] || '').slice(0, 50)}…` : '⚠ EMPTY'],
    ['choices', `${d.choicesReceived?.length || 0} choices, ${d.incorrectTextsCount} incorrect`],
  ];

  return (
    <div className="mt-3 sm:mt-6 rounded-xl sm:rounded-2xl border border-amber-500/30 bg-amber-500/5 overflow-hidden">
      <button 
        onClick={() => setExpanded(!expanded)} 
        className="w-full flex items-center justify-between p-3 sm:p-4 text-left"
      >
        <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-amber-500 flex items-center gap-2">
          <i className="fas fa-bug"></i> AI Debug Telemetry
        </span>
        <i className={`fas fa-chevron-${expanded ? 'up' : 'down'} text-amber-500 text-xs`}></i>
      </button>
      {expanded && (
        <div className="px-3 sm:px-4 pb-3 sm:pb-4">
          <div className="overflow-x-auto">
            <table className="w-full text-[9px] sm:text-xs font-mono">
              <tbody>
                {rows.map(([label, value, color], i) => (
                  <tr key={i} className={label.startsWith('────') ? '' : 'border-t border-white/5'}>
                    <td className="py-1 pr-3 font-bold text-[var(--text-muted)] whitespace-nowrap" style={label.startsWith('────') ? { color: color || 'var(--accent)', fontWeight: 900, paddingTop: '0.5rem' } : {}}>
                      {label.startsWith('────') ? label.replace(/─/g, '') : label}
                    </td>
                    <td className="py-1 font-bold break-all" style={{ color: color || 'var(--text-main)' }}>
                      {label.startsWith('────') ? '' : String(value ?? 'undefined')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
