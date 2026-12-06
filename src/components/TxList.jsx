import { useStore } from '../lib/store'
import { IN, OUT, KIND_LABEL, txCur } from '../lib/finance'
import { Money, Amt, Empty } from './ui'

export function TxRow({ t, onClick }) {
  const s = useStore()
  const cat = s.catOf(t.category_id)
  const isIn = IN.includes(t.kind), isOut = OUT.includes(t.kind)
  const cur = txCur(t, s.accounts)
  const glyph = t.kind === 'transfer' ? '⇄' : isIn ? '＋' : '−'
  const debt = t.debt_id ? s.debts.find(d => d.id === t.debt_id) : null
  const title = t.description || cat?.name || KIND_LABEL[t.kind]
  const where = t.kind === 'transfer' ? `${s.accName(t.account_id)} ← ${s.accName(t.to_account_id)}` : s.accName(t.account_id)
  const cross = (t.kind === 'transfer' && t.to_amount != null && Number(t.to_amount) !== Number(t.amount)) || (debt && debt.unit !== cur)
  const tone = t.kind === 'transfer' ? '' : isIn ? 'pos' : isOut ? 'neg' : ''
  return (
    <button type="button" className="tx" onClick={onClick}>
      <span className={`tx-ic ${t.kind === 'transfer' ? 'neutral' : isIn ? 'in' : 'out'}`}>{t.kind === 'income' || t.kind === 'expense' ? (cat?.icon || glyph) : glyph}</span>
      <span className="tx-main">
        <b>{title}</b>
        <small>
          {!['income', 'expense'].includes(t.kind) && <em className="tag">{KIND_LABEL[t.kind]}</em>}
          {t.occurred_on} · {where} · {s.personName(t.person_id)}
          {cross && t.kind === 'transfer' && <> · استُلم <Money v={t.to_amount} cur={s.accounts.find(a => a.id === t.to_account_id)?.currency} /></>}
          {cross && debt && <> · سوّى <Amt v={t.debt_amount} unit={debt.unit} karat={debt.karat} /> بسعر {Number(t.fx_price)}</>}
          {t._pending && <em className="tag warn">بانتظار المزامنة</em>}
        </small>
      </span>
      {t.account_id ? <Money v={t.amount} cur={cur} tone={tone} className="tx-amt" /> : <Amt v={t.amount} unit="GOLD" karat={debt?.karat} className="tx-amt" />}
    </button>
  )
}

export function TxList({ txs, onEdit, empty = 'لا توجد عمليات' }) {
  if (!txs.length) return <Empty text={empty} />
  return <div className="txlist">{txs.map(t => <TxRow key={t.id} t={t} onClick={() => onEdit?.(t)} />)}</div>
}
