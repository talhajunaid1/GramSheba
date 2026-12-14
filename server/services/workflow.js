// Application workflow (state machine). Every transition is stored in application_events with the
// responsible user, their role, remarks and a timestamp.
//
//   Draft → Submitted → Pending Verification (operator checked documents) → Under Review (secretary)
//         → Verified → Waiting for Chairman Approval → Approved → Completed (certificate issued)
//   Officials can return an application for correction (→ Returned → citizen resubmits → Submitted).
//   The Chairman can reject (→ Rejected).
const db = require('../db/database');
const notify = require('./notify');
const services = require('../../shared/services.json');
const { settings, nextNumber, randomCode, audit } = require('./core');
const { fail, now, addHours } = require('../lib/http');

const SERVICE = Object.fromEntries(services.services.map(s => [s.key, s]));
const STATUS = Object.fromEntries(services.application_statuses.map(([k, en, bn]) => [k, { en, bn }]));

const ACTIONS = {
  submit: { from: { citizen: ['draft'], operator: ['draft'] }, to: 'submitted' },
  resubmit: { from: { citizen: ['returned'], operator: ['returned'] }, to: 'submitted' },
  check: { from: { operator: ['submitted'], secretary: ['submitted'] }, to: 'pending_verification' },
  review: { from: { secretary: ['submitted', 'pending_verification'] }, to: 'under_review' },
  verify: { from: { secretary: ['under_review'] }, to: 'verified' },
  return: { from: { operator: ['submitted'], secretary: ['submitted', 'pending_verification', 'under_review'], chairman: ['awaiting_chairman'] }, to: 'returned', remarks: true },
  approve: { from: { chairman: ['awaiting_chairman'] }, to: 'approved' },
  reject: { from: { chairman: ['awaiting_chairman'] }, to: 'rejected', remarks: true },
  complete: { from: { secretary: ['approved'], operator: ['approved'], chairman: ['approved'] }, to: 'completed' }
};

// Which role is expected to act next, used for task lists, reminders and escalation.
const RESPONSIBLE = { submitted: ['operator', 'secretary'], pending_verification: ['secretary'], under_review: ['secretary'], awaiting_chairman: ['chairman'], approved: ['secretary', 'operator'] };
const ACTIVE = Object.keys(RESPONSIBLE);
const FINAL = ['rejected', 'completed'];

function slaHours(status) {
  if (status === 'submitted' || status === 'approved') return settings.num('sla_operator_hours');
  if (status === 'pending_verification' || status === 'under_review') return settings.num('sla_secretary_hours');
  if (status === 'awaiting_chairman') return settings.num('sla_chairman_hours');
  return 0;
}

function canAccess(user, app) {
  if (user.role === 'admin') return true;
  if (user.role === 'citizen') return app.citizen_id === user.id;
  return user.union_id === app.union_id;
}

// Which actions this user may perform on this application right now (used by the UI).
function allowedActions(user, app) {
  if (!canAccess(user, app)) return [];
  return Object.entries(ACTIONS)
    .filter(([, a]) => (a.from[user.role] || []).includes(app.status))
    .filter(([k]) => !(user.role === 'citizen' && app.citizen_id !== user.id && ['submit', 'resubmit'].includes(k)))
    .map(([k, a]) => ({ action: k, to: a.to, remarks: Boolean(a.remarks) }));
}

function event(appId, from, to, action, remarks, actor) {
  db.run('INSERT INTO application_events (application_id, from_status, to_status, action, remarks, actor_id, actor_role, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [appId, from, to, action, remarks || null, actor ? actor.id : null, actor ? actor.role : 'system', now()]);
}

function setStatus(app, to) {
  const hrs = slaHours(to);
  const stamp = now();
  const extra = { submitted: 'submitted_at', verified: 'verified_at', approved: 'decided_at', rejected: 'decided_at', completed: 'completed_at' }[to];
  db.run(`UPDATE applications SET status=?, due_at=?, last_reminder_at=NULL, escalated_at=NULL, updated_at=?${extra ? `, ${extra}=?` : ''} WHERE id=?`,
    extra ? [to, hrs ? addHours(hrs) : null, stamp, stamp, app.id] : [to, hrs ? addHours(hrs) : null, stamp, app.id]);
}

function serviceName(key) { const s = SERVICE[key]; return s ? { en: s.en, bn: s.bn } : { en: key, bn: key }; }

function notifyTransition(app, to, remarks) {
  const link = `/app/applications/${app.id}`;
  const svc = serviceName(app.service);
  const st = STATUS[to];
  const citizenMsg = {
    title: { en: `${app.tracking_no}: ${st.en}`, bn: `${app.tracking_no}: ${st.bn}` },
    body: {
      en: `Your ${svc.en} application is now "${st.en}".${remarks ? ` Remarks: ${remarks}` : ''}`,
      bn: `আপনার ${svc.bn} আবেদনের বর্তমান অবস্থা: "${st.bn}"।${remarks ? ` মন্তব্য: ${remarks}` : ''}`
    },
    smsText: { en: `Application ${app.tracking_no} is now: ${st.en}.${remarks ? ' ' + remarks.slice(0, 80) : ''}`, bn: `আবেদন ${app.tracking_no}: ${st.bn}।${remarks ? ' ' + remarks.slice(0, 80) : ''}` },
    link, type: 'application', ref_id: app.id
  };
  const important = ['returned', 'approved', 'rejected', 'submitted'].includes(to);
  notify.user(app.citizen_id, { ...citizenMsg, priority: ['returned', 'rejected'].includes(to) ? 'high' : 'normal' },
    { sms: important, email: ['returned', 'approved', 'rejected'].includes(to) });

  if (to === 'submitted') {
    notify.officials(app.union_id, ['operator', 'secretary'], {
      title: { en: `New application ${app.tracking_no}`, bn: `নতুন আবেদন ${app.tracking_no}` },
      body: { en: `${svc.en} for ${app.applicant_name} needs document checking.`, bn: `${app.applicant_name}-এর ${svc.bn} — কাগজপত্র যাচাই প্রয়োজন।` },
      link, type: 'task', ref_id: app.id
    });
  }
  if (to === 'pending_verification') {
    notify.officials(app.union_id, ['secretary'], {
      title: { en: `${app.tracking_no} ready for verification`, bn: `${app.tracking_no} যাচাইয়ের জন্য প্রস্তুত` },
      body: { en: `Documents checked. ${svc.en} for ${app.applicant_name} awaits your review.`, bn: `কাগজপত্র যাচাই সম্পন্ন। ${app.applicant_name}-এর ${svc.bn} আপনার পর্যালোচনার অপেক্ষায়।` },
      link, type: 'task', ref_id: app.id
    });
  }
  if (to === 'awaiting_chairman') {
    notify.officials(app.union_id, ['chairman'], {
      title: { en: `Approval needed: ${app.tracking_no}`, bn: `অনুমোদন প্রয়োজন: ${app.tracking_no}` },
      body: { en: `The UP Secretary verified the ${svc.en} application of ${app.applicant_name}. Please approve or reject it in your GramSheba dashboard.`, bn: `ইউপি সচিব ${app.applicant_name}-এর ${svc.bn} আবেদন যাচাই করেছেন। অনুগ্রহ করে ড্যাশবোর্ডে অনুমোদন বা প্রত্যাখ্যান করুন।` },
      smsText: { en: `Approval needed for ${app.tracking_no} (${svc.en}). Please check your dashboard.`, bn: `${app.tracking_no} (${svc.bn}) অনুমোদনের অপেক্ষায়। ড্যাশবোর্ড দেখুন।` },
      link, type: 'task', priority: 'high', ref_id: app.id
    }, { email: true, sms: true });
  }
  if (to === 'approved') {
    notify.officials(app.union_id, ['secretary', 'operator'], {
      title: { en: `Certificate ready to issue: ${app.tracking_no}`, bn: `সনদ প্রদানের জন্য প্রস্তুত: ${app.tracking_no}` },
      body: { en: `The Chairman approved this application. Print and issue the certificate, then mark it completed.`, bn: `চেয়ারম্যান অনুমোদন দিয়েছেন। সনদ প্রিন্ট করে প্রদান করুন এবং সম্পন্ন চিহ্নিত করুন।` },
      link, type: 'task', ref_id: app.id
    });
  }
}

function perform(req, appId, action, remarks) {
  const user = req.user;
  const def = ACTIONS[action];
  if (!def) fail(400, 'Unknown action', 'অজানা পদক্ষেপ');
  return db.tx(() => {
    const app = db.get('SELECT * FROM applications WHERE id = ?', [appId]);
    if (!app || !canAccess(user, app)) fail(404, 'Application not found', 'আবেদন পাওয়া যায়নি');
    const fromList = def.from[user.role] || [];
    if (!fromList.includes(app.status)) {
      fail(409, `This action is not allowed while the application is "${STATUS[app.status].en}"`, `আবেদনটি "${STATUS[app.status].bn}" অবস্থায় থাকায় এই পদক্ষেপ নেওয়া যাবে না`);
    }
    if (['submit', 'resubmit'].includes(action) && user.role === 'citizen' && app.citizen_id !== user.id) fail(403, 'Not your application', 'এটি আপনার আবেদন নয়');
    const text = remarks ? String(remarks).trim().slice(0, 1000) : '';
    if (def.remarks && text.length < 5) fail(400, 'Please write a clear remark (at least 5 characters)', 'অনুগ্রহ করে স্পষ্ট মন্তব্য লিখুন (কমপক্ষে ৫ অক্ষর)');
    if (['submit', 'resubmit'].includes(action)) {
      const docs = db.value("SELECT COUNT(*) FROM documents WHERE owner_type='application' AND owner_id=?", [app.id]);
      if (!docs) fail(400, 'Attach at least one supporting document before submitting', 'জমা দেওয়ার আগে অন্তত একটি প্রয়োজনীয় কাগজ সংযুক্ত করুন');
      const vs = db.value('SELECT verification_status FROM users WHERE id = ?', [app.citizen_id]);
      if (vs !== 'verified') fail(400, "The applicant's identity (NID) must be verified before submitting. Upload the NID copy from the profile page.", 'জমা দেওয়ার আগে আবেদনকারীর পরিচয় (এনআইডি) যাচাই হতে হবে। প্রোফাইল পেজ থেকে এনআইডি কপি আপলোড করুন।');
    }

    setStatus(app, def.to);
    event(app.id, app.status, def.to, action, text, user);
    let finalStatus = def.to;

    if (def.to === 'verified') {
      // Verified applications are forwarded to the Chairman automatically.
      setStatus({ ...app }, 'awaiting_chairman');
      event(app.id, 'verified', 'awaiting_chairman', 'forward', 'Forwarded to UP Chairman automatically', null);
      finalStatus = 'awaiting_chairman';
    }
    if (def.to === 'approved') {
      db.run('UPDATE applications SET certificate_no=?, verify_code=? WHERE id=?', [nextNumber('GSC'), randomCode(8), app.id]);
    }
    if (def.to === 'submitted' && !app.submitted_at) db.run('UPDATE applications SET submitted_at=? WHERE id=?', [now(), app.id]);

    audit(req, `application.${action}`, 'application', app.tracking_no, { from: app.status, to: finalStatus, remarks: text || undefined });
    const fresh = db.get('SELECT * FROM applications WHERE id = ?', [app.id]);
    notifyTransition(fresh, finalStatus, text);
    return fresh;
  });
}

module.exports = { ACTIONS, ACTIVE, FINAL, RESPONSIBLE, SERVICE, STATUS, perform, allowedActions, canAccess, slaHours, serviceName };
