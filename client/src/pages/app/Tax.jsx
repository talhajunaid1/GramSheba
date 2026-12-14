// Holding tax: citizens see their holdings, bills and receipts and can try the sandbox payment;
// officials manage the holdings register, yearly bills and record cash payments at the counter.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Kpi, Modal, PageHeader, SearchBox, Select, Skeleton, Tabs, useConfirm, useDebounced, useFetch, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { fmtDate, fmtDateTime, fmtMoney } from '../../lib/format';

const thisFY = () => { const d = new Date(); const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${y + 1}`; };
const METHOD = { bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash: 'Cash' };
const METHOD_BN = { card: 'কার্ড', cash: 'নগদ (কাউন্টার)' };
const methodLabel = (m, lang) => (lang === 'bn' && METHOD_BN[m]) || METHOD[m] || m;

function BillStatus({ s }) {
  const { t } = useLang();
  return s === 'paid' ? <Badge tone="green" dot>{t('Paid', 'পরিশোধিত')}</Badge> : s === 'waived' ? <Badge tone="gray">{t('Waived', 'মওকুফ')}</Badge> : <Badge tone="amber" dot>{t('Unpaid', 'অপরিশোধিত')}</Badge>;
}

// Sandbox checkout: makes it explicit that no real money moves.
function SandboxCheckout({ bill, holding, onClose, onDone }) {
  const { t, lang } = useLang();
  const toast = useToast();
  const [method, setMethod] = useState('bkash');
  const [payment, setPayment] = useState(null);
  const [busy, setBusy] = useState('');
  const start = async () => { setBusy('start'); try { setPayment(await api(`/tax/assessments/${bill.id}/pay`, { method: 'POST', body: { method } })); } catch (e) { toast.error(e); } finally { setBusy(''); } };
  const finish = async result => {
    setBusy(result);
    try {
      const p = await api(`/tax/payments/${payment.id}/sandbox`, { method: 'POST', body: { result } });
      if (p.status === 'success') toast.success(t('Sandbox payment completed — demo receipt created.', 'স্যান্ডবক্স পেমেন্ট সম্পন্ন — ডেমো রসিদ তৈরি হয়েছে।'));
      else toast.info(result === 'failed' ? t('Payment failed. The bill is still unpaid.', 'পেমেন্ট ব্যর্থ। বিলটি এখনো অপরিশোধিত।') : t('Payment cancelled.', 'পেমেন্ট বাতিল।'));
      onDone(p);
    } catch (e) { toast.error(e); } finally { setBusy(''); }
  };
  return (
    <Modal open onClose={onClose} title={t('Pay holding tax', 'হোল্ডিং ট্যাক্স পরিশোধ')} icon="card" size="sm">
      <Alert tone="warning" title={t('Sandbox (demo) mode', 'স্যান্ডবক্স (ডেমো) মোড')}>{t('No real payment gateway is connected. No money will be charged, and the receipt will be marked “not valid”. Pay at the Union Parishad counter for an official receipt.', 'কোনো আসল পেমেন্ট গেটওয়ে যুক্ত নেই। কোনো টাকা কাটা হবে না এবং রসিদে “বৈধ নয়” লেখা থাকবে। দাপ্তরিক রসিদের জন্য ইউনিয়ন পরিষদ কাউন্টারে পরিশোধ করুন।')}</Alert>
      <dl className="kv" style={{ margin: '18px 0' }}><dt>{t('Holding', 'হোল্ডিং')}</dt><dd>{holding.holding_no}</dd><dt>{t('Fiscal year', 'অর্থবছর')}</dt><dd>{bill.fiscal_year}</dd><dt>{t('Amount', 'পরিমাণ')}</dt><dd style={{ fontSize: 20 }}>{fmtMoney(bill.amount, lang)}</dd></dl>
      {!payment ? (
        <>
          <div className="choice-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
            {['bkash', 'nagad', 'card'].map(m => <label key={m} className={`choice ${method === m ? 'is-on' : ''}`} style={{ justifyContent: 'center' }}><input type="radio" name="m" checked={method === m} onChange={() => setMethod(m)} />{METHOD[m]}</label>)}
          </div>
          <Button block icon="arrowRight" loading={busy === 'start'} onClick={start}>{t('Continue to sandbox checkout', 'স্যান্ডবক্স চেকআউটে যান')}</Button>
        </>
      ) : (
        <>
          <p className="small muted" style={{ marginBottom: 12 }}>{t('Simulated gateway', 'সিমুলেটেড গেটওয়ে')} · {METHOD[payment.method]} · <span className="mono">{payment.txn_ref}</span></p>
          <div className="stack" style={{ gap: 10 }}>
            <Button block icon="check" loading={busy === 'success'} onClick={() => finish('success')}>{t('Simulate successful payment', 'সফল পেমেন্ট সিমুলেট করুন')}</Button>
            <Button block variant="danger-soft" icon="x" loading={busy === 'failed'} onClick={() => finish('failed')}>{t('Simulate failed payment', 'ব্যর্থ পেমেন্ট সিমুলেট করুন')}</Button>
            <Button block variant="ghost" loading={busy === 'cancelled'} onClick={() => finish('cancelled')}>{t('Cancel', 'বাতিল')}</Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function HoldingModal({ id, onClose, onChanged }) {
  const { t, lang, digits, pick } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch(() => api(`/tax/holdings/${id}`), [id]);
  const [pay, setPay] = useState(null);
  const [bill, setBill] = useState({ fiscal_year: thisFY(), amount: '', due_date: '' });
  const staff = ['operator', 'secretary', 'admin'].includes(user.role);
  const cashier = ['operator', 'secretary'].includes(user.role);
  const addBill = async () => {
    try { await api(`/tax/holdings/${id}/assessments`, { method: 'POST', body: bill }); toast.success(t('Bill created', 'বিল তৈরি হয়েছে')); reload(true); onChanged && onChanged(); } catch (e) { toast.error(e); }
  };
  const cash = async b => {
    if (!(await confirm({ title: t('Record cash payment?', 'নগদ পরিশোধ রেকর্ড করবেন?'), message: t(`Confirm that ${fmtMoney(b.amount, 'en')} for ${b.fiscal_year} was received at the counter. An official receipt will be generated under your name.`, `নিশ্চিত করুন যে ${b.fiscal_year} অর্থবছরের ${fmtMoney(b.amount, 'bn')} কাউন্টারে গ্রহণ করা হয়েছে। আপনার নামে দাপ্তরিক রসিদ তৈরি হবে।`), confirmText: t('Record payment', 'পরিশোধ রেকর্ড') }))) return;
    try { const p = await api(`/tax/assessments/${b.id}/cash`, { method: 'POST', body: { reference: 'Counter' } }); toast.success(t(`Receipt ${p.receipt_no} created`, `রসিদ ${p.receipt_no} তৈরি হয়েছে`)); reload(true); onChanged && onChanged(); } catch (e) { toast.error(e); }
  };
  return (
    <Modal open onClose={onClose} title={data ? `${t('Holding', 'হোল্ডিং')} ${data.holding.holding_no}` : t('Holding', 'হোল্ডিং')} icon="home" size="lg">
      {loading && !data ? <Skeleton rows={3} /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <div className="stack-lg">
          <dl className="kv">
            <dt>{t('Owner', 'মালিক')}</dt><dd>{data.holding.owner_name}{data.holding.owner_phone ? ` · ${data.holding.owner_phone}` : ''} {data.holding.owner_id ? <Badge tone="green" icon="user">{t('Linked to account', 'অ্যাকাউন্টে যুক্ত')}</Badge> : null}</dd>
            <dt>{t('Location', 'অবস্থান')}</dt><dd>{t('Ward', 'ওয়ার্ড')} {digits(data.holding.ward_no)}{data.holding.village ? `, ${pick(data.holding.village.name, data.holding.village.bn_name)}` : ''}, {pick(data.location.union_name, data.location.union_bn)}</dd>
            <dt>{t('Annual tax', 'বার্ষিক ট্যাক্স')}</dt><dd>{fmtMoney(data.holding.annual_tax, lang)}</dd>
          </dl>
          <div className="table-wrap card" style={{ animation: 'none' }}>
            <table className="table"><thead><tr><th>{t('Fiscal year', 'অর্থবছর')}</th><th className="num">{t('Amount', 'পরিমাণ')}</th><th>{t('Due date', 'শেষ তারিখ')}</th><th>{t('Status', 'অবস্থা')}</th><th /></tr></thead>
              <tbody>{data.bills.map(b => (
                <tr key={b.id}><td>{digits(b.fiscal_year)}</td><td className="num"><b>{fmtMoney(b.amount, lang)}</b></td><td>{b.due_date ? fmtDate(b.due_date, lang) : '—'}</td><td><BillStatus s={b.status} /></td>
                  <td className="acts">{b.status === 'unpaid' && user.role === 'citizen' && <Button size="sm" icon="card" onClick={() => setPay(b)}>{t('Pay', 'পরিশোধ')}</Button>}{b.status === 'unpaid' && cashier && <Button size="sm" variant="outline" icon="receipt" onClick={() => cash(b)}>{t('Record cash', 'নগদ রেকর্ড')}</Button>}</td></tr>))}
                {!data.bills.length && <tr><td colSpan={5} className="muted small">{t('No bills yet.', 'এখনো কোনো বিল নেই।')}</td></tr>}</tbody></table>
          </div>
          {staff && (
            <div className="card" style={{ animation: 'none' }}><div className="card-body">
              <h4 style={{ marginBottom: 12 }}>{t('Create a bill', 'বিল তৈরি করুন')}</h4>
              <div className="grid-3">
                <Field label={t('Fiscal year', 'অর্থবছর')}><Input value={bill.fiscal_year} onChange={e => setBill({ ...bill, fiscal_year: e.target.value })} placeholder="2026-2027" /></Field>
                <Field label={t('Amount (blank = annual tax)', 'পরিমাণ (খালি = বার্ষিক ট্যাক্স)')}><Input type="number" min="1" value={bill.amount} onChange={e => setBill({ ...bill, amount: e.target.value })} /></Field>
                <Field label={t('Due date', 'শেষ তারিখ')} optional><Input type="date" value={bill.due_date} onChange={e => setBill({ ...bill, due_date: e.target.value })} /></Field>
              </div>
              <Button icon="plus" onClick={addBill}>{t('Create bill', 'বিল তৈরি')}</Button>
            </div></div>
          )}
          <div>
            <h4 style={{ marginBottom: 10 }}>{t('Payment history', 'পরিশোধের ইতিহাস')}</h4>
            {!data.payments.length ? <p className="muted small">{t('No payments yet.', 'এখনো কোনো পরিশোধ নেই।')}</p> : <PaymentsTable rows={data.payments} />}
          </div>
        </div>
      )}
      {pay && <SandboxCheckout bill={pay} holding={data.holding} onClose={() => setPay(null)} onDone={() => { setPay(null); reload(true); onChanged && onChanged(); }} />}
    </Modal>
  );
}

function PaymentsTable({ rows, showHolding }) {
  const { t, lang, digits } = useLang();
  const st = { success: ['green', t('Success', 'সফল')], failed: ['red', t('Failed', 'ব্যর্থ')], pending: ['amber', t('Pending', 'অপেক্ষমাণ')], cancelled: ['gray', t('Cancelled', 'বাতিল')] };
  return (
    <div className="table-wrap">
      <table className="table"><thead><tr><th>{t('Receipt', 'রসিদ')}</th>{showHolding && <th>{t('Holding', 'হোল্ডিং')}</th>}<th>{t('Fiscal year', 'অর্থবছর')}</th><th>{t('Method', 'পদ্ধতি')}</th><th className="num">{t('Amount', 'পরিমাণ')}</th><th>{t('Status', 'অবস্থা')}</th><th>{t('Date', 'তারিখ')}</th><th /></tr></thead>
        <tbody>{rows.map(p => (
          <tr key={p.id}><td className="mono small">{p.receipt_no || '—'}</td>{showHolding && <td><div className="cell-main"><b>{p.holding_no}</b><small>{p.owner_name}</small></div></td>}<td>{digits(p.fiscal_year)}</td>
            <td>{methodLabel(p.method, lang)} {p.mode === 'sandbox' && <Badge tone="orange">{t('Sandbox', 'স্যান্ডবক্স')}</Badge>}</td><td className="num"><b>{fmtMoney(p.amount, lang)}</b></td>
            <td><Badge tone={st[p.status][0]} dot>{st[p.status][1]}</Badge></td><td className="small faint nowrap">{fmtDateTime(p.completed_at || p.created_at, lang)}</td>
            <td className="acts">{p.status === 'success' && <Link className="btn btn-outline btn-sm" to={`/app/tax/receipt/${p.id}`}><Icon name="receipt" size={14} /><span>{t('Receipt', 'রসিদ')}</span></Link>}</td></tr>))}</tbody></table>
    </div>
  );
}

function CitizenTax() {
  const { t, lang, num, digits } = useLang();
  const holdings = useFetch(() => api('/tax/holdings'), []);
  const payments = useFetch(() => api('/tax/payments'), []);
  const [open, setOpen] = useState(null);
  const due = (holdings.data || []).reduce((a, h) => a + h.due_amount, 0);
  return (
    <>
      <PageHeader icon="receipt" title={t('My holding tax', 'আমার হোল্ডিং ট্যাক্স')} subtitle={t('Holdings registered in your name by the Union Parishad, matched by your mobile number.', 'আপনার মোবাইল নম্বর অনুযায়ী ইউনিয়ন পরিষদে আপনার নামে নিবন্ধিত হোল্ডিং।')} />
      <Alert tone="warning" title={t('Online payment is a sandbox demo', 'অনলাইন পেমেন্ট একটি স্যান্ডবক্স ডেমো')} style={{ marginBottom: 18 }}>{t('No real money is taken online yet. Sandbox payments are marked “SANDBOX” on receipts. To pay for real, pay at the Union Parishad counter — the official records a cash receipt here.', 'এখনো অনলাইনে কোনো আসল টাকা নেওয়া হয় না। স্যান্ডবক্স পরিশোধের রসিদে “SANDBOX” লেখা থাকে। আসল পরিশোধের জন্য ইউনিয়ন পরিষদের কাউন্টারে দিন — কর্মকর্তা এখানে নগদ রসিদ রেকর্ড করবেন।')}</Alert>
      <div className="kpis" style={{ marginBottom: 22 }}>
        <Kpi icon="home" tone="green" label={t('My holdings', 'আমার হোল্ডিং')} value={num((holdings.data || []).length)} />
        <Kpi icon="alert" tone="amber" label={t('Total due', 'মোট বকেয়া')} value={fmtMoney(due, lang)} />
        <Kpi icon="checkCircle" tone="blue" label={t('Payments made', 'সম্পন্ন পরিশোধ')} value={num((payments.data || []).filter(p => p.status === 'success').length)} />
      </div>
      {holdings.loading ? <Skeleton rows={2} /> : holdings.error ? <ErrorState error={holdings.error} onRetry={holdings.reload} /> : !holdings.data.length ? (
        <Card><Empty icon="home" title={t('No holdings linked to your account', 'আপনার অ্যাকাউন্টে কোনো হোল্ডিং যুক্ত নেই')} text={t('Ask the Union Parishad office to register your holding with your mobile number.', 'ইউনিয়ন পরিষদ অফিসকে আপনার মোবাইল নম্বরসহ হোল্ডিং নিবন্ধন করতে বলুন।')} /></Card>
      ) : (
        <div className="cols-2">{holdings.data.map(h => (
          <Card key={h.id} title={`${t('Holding', 'হোল্ডিং')} ${h.holding_no}`} icon="home" actions={<Button size="sm" variant="outline" onClick={() => setOpen(h.id)}>{t('Bills & pay', 'বিল ও পরিশোধ')}</Button>}>
            <dl className="kv"><dt>{t('Ward', 'ওয়ার্ড')}</dt><dd>{digits(h.ward_no)}{h.village_name ? `, ${lang === 'bn' ? h.village_bn || h.village_name : h.village_name}` : ''}</dd>
              <dt>{t('Annual tax', 'বার্ষিক ট্যাক্স')}</dt><dd>{fmtMoney(h.annual_tax, lang)}</dd>
              <dt>{t('Due now', 'বর্তমান বকেয়া')}</dt><dd>{h.due_amount > 0 ? <Badge tone="amber" dot>{fmtMoney(h.due_amount, lang)}</Badge> : <Badge tone="green" dot>{t('Nothing due', 'কোনো বকেয়া নেই')}</Badge>}</dd></dl>
          </Card>))}</div>
      )}
      <div style={{ marginTop: 22 }}><Card title={t('Payment history', 'পরিশোধের ইতিহাস')} icon="history" pad={false}>
        {payments.data && payments.data.length ? <PaymentsTable rows={payments.data} showHolding /> : <Empty icon="receipt" title={t('No payments yet', 'এখনো কোনো পরিশোধ নেই')} />}
      </Card></div>
      {open && <HoldingModal id={open} onClose={() => setOpen(null)} onChanged={() => { holdings.reload(true); payments.reload(true); }} />}
    </>
  );
}

function OfficialTax() {
  const { t, lang, num, digits } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('holdings');
  const [q, setQ] = useState('');
  const [ward, setWard] = useState('');
  const dq = useDebounced(q);
  const holdings = useFetch(() => api(`/tax/holdings?${new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(ward ? { ward } : {}) })}`), [dq, ward]);
  const payments = useFetch(() => api('/tax/payments?limit=200'), []);
  const [open, setOpen] = useState(null);
  const [add, setAdd] = useState(false);
  const [h, setH] = useState({ property_type: 'residential' });
  const [bulk, setBulk] = useState({ fiscal_year: thisFY(), due_date: '' });
  const canEdit = ['operator', 'secretary', 'admin'].includes(user.role);
  const saveHolding = async () => {
    try { await api('/tax/holdings', { method: 'POST', body: h }); toast.success(t('Holding registered', 'হোল্ডিং নিবন্ধিত হয়েছে')); setAdd(false); setH({ property_type: 'residential' }); holdings.reload(true); } catch (e) { toast.error(e); }
  };
  const runBulk = async () => {
    try { const r = await api('/tax/assess-bulk', { method: 'POST', body: bulk }); toast.success(t(`${r.created} bill(s) created`, `${num(r.created)}টি বিল তৈরি হয়েছে`)); holdings.reload(true); } catch (e) { toast.error(e); }
  };
  const collected = (payments.data || []).filter(p => p.status === 'success' && p.mode === 'office').reduce((a, p) => a + p.amount, 0);
  const due = (holdings.data || []).reduce((a, x) => a + x.due_amount, 0);
  return (
    <>
      <PageHeader icon="receipt" title={t('Holding tax management', 'হোল্ডিং ট্যাক্স ব্যবস্থাপনা')} subtitle={t('Holdings register, yearly bills and counter payments of your Union.', 'আপনার ইউনিয়নের হোল্ডিং রেজিস্টার, বার্ষিক বিল ও কাউন্টার পরিশোধ।')} actions={canEdit && user.role !== 'admin' && <Button icon="plus" onClick={() => setAdd(true)}>{t('Register holding', 'হোল্ডিং নিবন্ধন')}</Button>} />
      <div className="kpis" style={{ marginBottom: 22 }}>
        <Kpi icon="home" tone="green" label={t('Holdings', 'হোল্ডিং')} value={num((holdings.data || []).length)} />
        <Kpi icon="alert" tone="amber" label={t('Outstanding', 'বকেয়া')} value={fmtMoney(due, lang)} />
        <Kpi icon="receipt" tone="blue" label={t('Collected at counter', 'কাউন্টারে আদায়')} value={fmtMoney(collected, lang)} hint={t('Sandbox payments excluded', 'স্যান্ডবক্স পেমেন্ট বাদে')} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'holdings', label: t('Holdings', 'হোল্ডিং'), icon: 'home' }, { value: 'payments', label: t('Payments', 'পরিশোধ'), icon: 'receipt' }, ...(['secretary', 'admin'].includes(user.role) ? [{ value: 'bulk', label: t('Yearly bills', 'বার্ষিক বিল'), icon: 'calendar' }] : [])]} />
      {tab === 'holdings' && (
        <Card pad={false}>
          <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder={t('Holding no., owner, phone', 'হোল্ডিং নং, মালিক, ফোন')} />
            <Select value={ward} onChange={e => setWard(e.target.value)} placeholder={t('All wards', 'সকল ওয়ার্ড')} options={Array.from({ length: 9 }, (_, i) => ({ value: i + 1, label: `${t('Ward', 'ওয়ার্ড')} ${digits(i + 1)}` }))} /></div>
          {holdings.loading && !holdings.data ? <Skeleton rows={4} /> : !holdings.data.length ? <Empty icon="home" title={t('No holdings registered', 'কোনো হোল্ডিং নিবন্ধিত নেই')} /> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>{t('Holding no.', 'হোল্ডিং নং')}</th><th>{t('Owner', 'মালিক')}</th><th>{t('Ward', 'ওয়ার্ড')}</th><th className="num">{t('Annual tax', 'বার্ষিক ট্যাক্স')}</th><th className="num">{t('Due', 'বকেয়া')}</th><th /></tr></thead>
              <tbody>{holdings.data.map(x => (
                <tr key={x.id} className="is-clickable" onClick={() => setOpen(x.id)}><td><b>{x.holding_no}</b></td><td><div className="cell-main"><b>{x.owner_name}</b><small>{x.owner_phone || '—'}</small></div></td><td>{digits(x.ward_no)}{x.village_name ? `, ${lang === 'bn' ? x.village_bn || x.village_name : x.village_name}` : ''}</td>
                  <td className="num">{fmtMoney(x.annual_tax, lang)}</td><td className="num">{x.due_amount > 0 ? <Badge tone="amber">{fmtMoney(x.due_amount, lang)}</Badge> : <Badge tone="green">{t('None', 'নেই')}</Badge>}</td><td className="acts"><Icon name="chevronRight" size={16} /></td></tr>))}</tbody></table></div>
          )}
        </Card>
      )}
      {tab === 'payments' && <Card pad={false}>{payments.data && payments.data.length ? <PaymentsTable rows={payments.data} showHolding /> : <Empty icon="receipt" title={t('No payments yet', 'এখনো কোনো পরিশোধ নেই')} />}</Card>}
      {tab === 'bulk' && (
        <Card title={t('Create yearly bills for all holdings', 'সকল হোল্ডিংয়ের বার্ষিক বিল তৈরি')} icon="calendar" subtitle={t('Creates a bill at each holding’s annual tax for holdings that do not have one for the year yet. Owners are notified.', 'যেসব হোল্ডিংয়ের এ বছরের বিল নেই সেগুলোর জন্য বার্ষিক ট্যাক্স অনুযায়ী বিল তৈরি হবে। মালিকদের জানানো হবে।')}>
          <div className="grid-3">
            <Field label={t('Fiscal year', 'অর্থবছর')}><Input value={bulk.fiscal_year} onChange={e => setBulk({ ...bulk, fiscal_year: e.target.value })} /></Field>
            <Field label={t('Due date', 'শেষ তারিখ')} optional><Input type="date" value={bulk.due_date} onChange={e => setBulk({ ...bulk, due_date: e.target.value })} /></Field>
          </div>
          {user.role === 'admin' ? <Alert tone="info">{t('Administrators create bills per Union from a Union official account.', 'অ্যাডমিন ইউনিয়ন কর্মকর্তার অ্যাকাউন্ট থেকে বিল তৈরি করেন।')}</Alert> : <Button icon="plus" onClick={runBulk}>{t('Create bills', 'বিল তৈরি করুন')}</Button>}
        </Card>
      )}
      {open && <HoldingModal id={open} onClose={() => setOpen(null)} onChanged={() => { holdings.reload(true); payments.reload(true); }} />}
      <Modal open={add} onClose={() => setAdd(false)} title={t('Register a holding', 'হোল্ডিং নিবন্ধন')} icon="home" footer={<><Button variant="ghost" onClick={() => setAdd(false)}>{t('Cancel', 'বাতিল')}</Button><Button icon="check" onClick={saveHolding}>{t('Save', 'সংরক্ষণ')}</Button></>}>
        <div className="grid-2">
          <Field label={t('Holding number', 'হোল্ডিং নম্বর')} required><Input value={h.holding_no || ''} onChange={e => setH({ ...h, holding_no: e.target.value })} placeholder="H-04-120" /></Field>
          <Field label={t('Ward', 'ওয়ার্ড')} required><Select value={h.ward_no || ''} onChange={e => setH({ ...h, ward_no: e.target.value })} placeholder="—" options={Array.from({ length: 9 }, (_, i) => ({ value: i + 1, label: `${t('Ward', 'ওয়ার্ড')} ${digits(i + 1)}` }))} /></Field>
          <Field label={t("Owner's name", 'মালিকের নাম')} required><Input value={h.owner_name || ''} onChange={e => setH({ ...h, owner_name: e.target.value })} /></Field>
          <Field label={t("Owner's mobile", 'মালিকের মোবাইল')} optional hint={t('Links the holding to the citizen’s account', 'হোল্ডিংটি নাগরিকের অ্যাকাউন্টে যুক্ত করে')}><Input value={h.owner_phone || ''} onChange={e => setH({ ...h, owner_phone: e.target.value })} placeholder="01XXXXXXXXX" /></Field>
          <Field label={t('Property type', 'সম্পত্তির ধরন')}><Select value={h.property_type} onChange={e => setH({ ...h, property_type: e.target.value })} options={[['residential', t('Residential', 'আবাসিক')], ['commercial', t('Commercial', 'বাণিজ্যিক')], ['mixed', t('Mixed', 'মিশ্র')], ['other', t('Other', 'অন্যান্য')]].map(([v, l]) => ({ value: v, label: l }))} /></Field>
          <Field label={t('Annual tax (৳)', 'বার্ষিক ট্যাক্স (৳)')} required><Input type="number" min="1" value={h.annual_tax || ''} onChange={e => setH({ ...h, annual_tax: e.target.value })} /></Field>
          <Field label={t('Address', 'ঠিকানা')} optional className="span-2"><Input value={h.address || ''} onChange={e => setH({ ...h, address: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}

export default function Tax() {
  const { user } = useAuth();
  return user.role === 'citizen' ? <CitizenTax /> : <OfficialTax />;
}
