import { AnimatePresence, motion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import type { Quiz as QuizT } from '../lesson/types'
import { Rich } from '../lesson/Rich'
import { useProgress } from '../store/progress'

export function Quiz({ quiz, storeKey }: { quiz: QuizT; storeKey: string }) {
  const chosen = useProgress((s) => s.quiz[storeKey])
  const answer = useProgress((s) => s.answer)
  const answered = chosen !== undefined
  const correct = chosen === quiz.answer
  return (
    <div className="space-y-3">
      <p className="font-medium leading-snug text-ink">
        <Rich text={quiz.question} />
      </p>
      <div className="space-y-2">
        {quiz.choices.map((c, i) => {
          const isAnswer = i === quiz.answer
          const isChosen = i === chosen
          let cls = 'border-line bg-card/80 hover:border-muted'
          if (answered && isAnswer) cls = 'border-ok text-ink bg-card/80'
          else if (answered && isChosen) cls = 'border-danger text-danger bg-card/80'
          else if (answered) cls = 'border-line bg-card/60 opacity-50'
          return (
            <motion.button
              key={i}
              whileTap={{ scale: answered ? 1 : 0.98 }}
              animate={answered && isChosen && !correct ? { x: [0, -6, 6, -3, 0] } : {}}
              transition={{ duration: 0.35 }}
              disabled={answered}
              onClick={() => answer(storeKey, i)}
              className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left text-sm text-ink transition-colors ${cls}`}
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current font-mono text-[0.62rem] text-muted">
                {answered && isAnswer ? <Check size={14} /> : answered && isChosen ? <X size={14} /> : String.fromCharCode(65 + i)}
              </span>
              <span>
                <Rich text={c} />
              </span>
            </motion.button>
          )
        })}
      </div>
      <AnimatePresence>
        {answered && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="overflow-hidden"
          >
            <div className={`border-l-2 py-1 pl-3 text-sm leading-relaxed text-muted ${correct ? 'border-ok' : 'border-danger'}`}>
              <div className={`eyebrow mb-1 ${correct ? '!text-ok' : '!text-danger'}`}>
                {correct ? 'Bien vu !' : 'Pas tout à fait'}
              </div>
              <Rich text={quiz.explanation} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
