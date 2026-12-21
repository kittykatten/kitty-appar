// Datalager för lånet. Två varianter med samma gränssnitt:
// - firebaseStore: riktiga data i Firestore under apps/lan
// - demoStore: exempeldata i minnet (?demo=agare eller ?demo=lantagare)

export async function firebaseStore() {
  const fb = await import('../shared/vendor/firebase.js');
  const { firebaseConfig } = await import('../shared/firebase-config.js');
  if (firebaseConfig.apiKey === 'FYLL_I') throw new Error('not-configured');
  const app = fb.initializeApp(firebaseConfig);
  const auth = fb.getAuth(app);
  const db = fb.getFirestore(app);
  const root = fb.doc(db, 'apps', 'lan');
  const payments = fb.collection(db, 'apps', 'lan', 'payments');
  const pending = fb.collection(db, 'apps', 'lan', 'pending');
  const list = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
  fb.getRedirectResult(auth).catch(() => {});

  return {
    demo: false,
    onUser(cb) { return fb.onAuthStateChanged(auth, u => cb(u ? { email: u.email, name: u.displayName } : null)); },
    async signIn() {
      const p = new fb.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      try { await fb.signInWithPopup(auth, p); }
      catch (e) {
        if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) await fb.signInWithRedirect(auth, p);
        else throw e;
      }
    },
    signOut() { return fb.signOut(auth); },
    watchConfig(cb, err) { return fb.onSnapshot(root, s => cb(s.exists() ? s.data() : null), err); },
    watchPayments(cb, err) { return fb.onSnapshot(payments, s => cb(list(s)), err); },
    watchPending(cb, err) { return fb.onSnapshot(pending, s => cb(list(s)), err); },
    saveConfig(c) { return fb.setDoc(root, { ...c, updatedAt: fb.serverTimestamp() }); },
    addPayment(p) { return fb.addDoc(payments, { ...p, createdAt: fb.serverTimestamp() }); },
    updatePayment(id, p) { return fb.updateDoc(fb.doc(payments, id), p); },
    deletePayment(id) { return fb.deleteDoc(fb.doc(payments, id)); },
    addPending(p, email) { return fb.addDoc(pending, { date: p.date, amount: p.amount, note: p.note, status: 'pending', createdBy: email, createdAt: fb.serverTimestamp() }); },
    async approvePending(p) {
      const b = fb.writeBatch(db);
      b.set(fb.doc(payments), { date: p.date, amount: p.amount, type: 'insattning', note: p.note || '', fromBorrower: true, createdAt: fb.serverTimestamp() });
      b.delete(fb.doc(pending, p.id));
      return b.commit();
    },
    rejectPending(id, comment) { return fb.updateDoc(fb.doc(pending, id), { status: 'rejected', comment }); },
    deletePending(id) { return fb.deleteDoc(fb.doc(pending, id)); },
  };
}

export function demoStore(role) {
  const owner = 'anna@exempel.se', borrower = 'erik@exempel.se';
  const state = {
    config: {
      ownerEmail: owner, lenderName: 'Anna Exempel', borrowerName: 'Erik Exempel',
      amount: 40000, payoutDate: '2026-12-21', goalStart: '2027-01', monthly: 850, endDate: '2031-12-31',
      bank: 'Exempelbanken', clearing: '1234', account: '1234567',
    },
    payments: [
      { id: 'p1', date: '2027-01-27', amount: 850, type: 'insattning', note: 'Stående överföring' },
      { id: 'p2', date: '2027-02-03', amount: 1500, type: 'insattning', note: 'Elräkningen var lägre än väntat' },
      { id: 'p3', date: '2027-02-20', amount: 350, type: 'avdrag', note: 'Sportkontot' },
      { id: 'p4', date: '2027-03-25', amount: 400, type: 'insattning', note: '' },
    ],
    pending: [{ id: 'q1', date: '2027-04-12', amount: 1000, note: 'Swish', status: 'pending', createdBy: borrower }],
  };
  const subs = { config: [], payments: [], pending: [] };
  const emit = k => subs[k].forEach(cb => cb(structuredClone(state[k])));
  const watch = k => cb => { subs[k].push(cb); setTimeout(() => cb(structuredClone(state[k]))); return () => {}; };
  let n = 100;
  const user = { email: role === 'lantagare' ? borrower : owner, name: role === 'lantagare' ? 'Erik' : 'Anna' };
  return {
    demo: true,
    onUser(cb) { setTimeout(() => cb(user)); return () => {}; },
    async signIn() {}, async signOut() {},
    watchConfig: watch('config'), watchPayments: watch('payments'), watchPending: watch('pending'),
    async saveConfig(c) { state.config = { ...c }; emit('config'); },
    async addPayment(p) { state.payments.push({ id: 'p' + n++, ...p }); emit('payments'); },
    async updatePayment(id, p) { Object.assign(state.payments.find(x => x.id === id), p); emit('payments'); },
    async deletePayment(id) { state.payments = state.payments.filter(x => x.id !== id); emit('payments'); },
    async addPending(p, email) { state.pending.push({ id: 'q' + n++, ...p, status: 'pending', createdBy: email }); emit('pending'); },
    async approvePending(p) {
      state.payments.push({ id: 'p' + n++, date: p.date, amount: p.amount, type: 'insattning', note: p.note || '', fromBorrower: true });
      state.pending = state.pending.filter(x => x.id !== p.id); emit('payments'); emit('pending');
    },
    async rejectPending(id, comment) { Object.assign(state.pending.find(x => x.id === id), { status: 'rejected', comment }); emit('pending'); },
    async deletePending(id) { state.pending = state.pending.filter(x => x.id !== id); emit('pending'); },
  };
}
