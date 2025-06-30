import { supabase, clinicId } from './db.js';

let selectedAppointment = null;
let sortDesc = true;
let sortDescAccom = true;

// Progress bar
function startLoadingBar() {
  const bar = document.getElementById('loading-bar');
  bar.style.width = '0%';
  bar.style.opacity = '1';
  setTimeout(() => bar.style.width = '80%', 50);
}

function finishLoadingBar() {
  const bar = document.getElementById('loading-bar');
  bar.style.width = '100%';
  setTimeout(() => {
    bar.style.opacity = '0';
    bar.style.width = '0%';
  }, 500);
}

async function loadClinicName() {
  const heading = document.getElementById('clinic-name');
  const { data, error } = await supabase
    .from('clinics')
    .select('name')
    .eq('id', clinicId)
    .single();
  heading.innerText = error || !data ? 'Clinic Name Unavailable' : data.name;
}

function formatTimeTo12Hr(timeStr) {
  if (!timeStr) return '';
  const [hourStr, minuteStr] = timeStr.split(':');
  let hour = parseInt(hourStr, 10);
  const minute = minuteStr || '00';
  const ampm = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${ampm}`;
}

function showPage(page, options = {}) {
  document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
  document.getElementById(page).style.display = 'block';

  if (page === 'requests') loadAppointments();
  if (page === 'accommodated') loadApprovedPatients();

  if (page === 'details') {
    const isManage = options.manageMode === true;
    if (!isManage) {
      document.getElementById('details-title').innerHTML = '';
      document.getElementById('details-content').innerHTML = '';
      document.getElementById('completed-list').style.display = 'block';
      loadCompletedAppointments();
    } else {
      document.getElementById('completed-list').style.display = 'none';
    }
  }
}

// Sort toggles
document.getElementById('sort-toggle').addEventListener('click', () => {
  sortDesc = !sortDesc;
  document.getElementById('sort-toggle').innerText = sortDesc ? 'Sort: Newest' : 'Sort: Oldest';
  loadAppointments();
  loadCompletedAppointments();
});

window.toggleSortAccom = function () {
  sortDescAccom = !sortDescAccom;
  document.getElementById('accom-sort-toggle').innerText = sortDescAccom ? 'Sort: Newest' : 'Sort: Oldest';
  loadApprovedPatients();
};

async function getPatientInfo(user_id) {
  const { data, error } = await supabase
    .from('patients')
    .select('full_name, address')
    .eq('id', user_id)
    .single();
  return error ? { name: 'Unknown', address: 'No address' } : {
    name: data.full_name,
    address: data.address
  };
}

// Requests
async function loadAppointments() {
  startLoadingBar();
  const list = document.getElementById('appointments-list');

  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('status', 'pending')
    .order('created_at', { ascending: !sortDesc });

  if (error) {
    list.innerHTML = 'Error loading data.';
    finishLoadingBar();
    return;
  }

  list.innerHTML = '';
  for (const app of data) {
    const { name } = await getPatientInfo(app.user_id);
    const time12Hr = formatTimeTo12Hr(app.time);
    const div = document.createElement('div');
    div.className = 'appointment';
    div.innerHTML = `
      <strong>${name}</strong><br>
      Date: ${app.date}<br>
      Time: ${time12Hr}<br>
      Reason: ${app.reason}<br>
      <button onclick="confirmAndApprove('${app.id}')">Approve</button>
      <button onclick="confirmAndDecline('${app.id}')">Decline</button>
    `;
    list.appendChild(div);
  }

  finishLoadingBar();
}

// Approve/Decline
function confirmAndApprove(id) {
  if (confirm("Approve this appointment?")) updateAppointmentStatus(id, 'approved');
}

function confirmAndDecline(id) {
  if (confirm("Decline this appointment?")) updateAppointmentStatus(id, 'declined');
}

async function updateAppointmentStatus(id, status) {
  const { error } = await supabase
    .from('appointments')
    .update({ status })
    .eq('id', id);
  if (!error) loadAppointments();
  else alert('Failed to update status.');
}

// Accommodated
async function loadApprovedPatients() {
  startLoadingBar();
  const list = document.getElementById('accommodated-list');

  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('status', 'approved')
    .order('created_at', { ascending: !sortDescAccom });

  if (error) {
    list.innerHTML = 'Error loading data.';
    finishLoadingBar();
    return;
  }

  list.innerHTML = '';
  for (const app of data) {
    const { name } = await getPatientInfo(app.user_id);
    const time12Hr = formatTimeTo12Hr(app.time);
    const div = document.createElement('div');
    div.className = 'patient';
    div.innerHTML = `
      <strong>${name}</strong><br>
      Date: ${app.date}<br>
      Time: ${time12Hr}<br>
      Reason: ${app.reason}<br>
      <button onclick='managePatient(${JSON.stringify(app)})'>Manage</button>
    `;
    list.appendChild(div);
  }

  finishLoadingBar();
}

// Completed
async function loadCompletedAppointments() {
  const list = document.getElementById('completed-list');
  if (!list) return;

  startLoadingBar();

  const [appointmentsRes, patientsRes, prescRes, billingRes] = await Promise.all([
    supabase
      .from('appointments')
      .select('*')
      .eq('clinic_id', clinicId)
      .eq('status', 'completed'),
    supabase.from('patients').select('id, full_name, address'),
    supabase.from('prescriptions').select('*'),
    supabase.from('billings').select('*')
  ]);

  if (
    appointmentsRes.error || patientsRes.error ||
    prescRes.error || billingRes.error
  ) {
    list.innerHTML = 'Error loading data.';
    finishLoadingBar();
    return;
  }

  list.innerHTML = '';

  const appointments = appointmentsRes.data;
  const prescriptions = prescRes.data;
  const billings = billingRes.data;

  const patientAppointmentsMap = new Map();

  for (const app of appointments) {
    if (!patientAppointmentsMap.has(app.user_id)) {
      patientAppointmentsMap.set(app.user_id, []);
    }
    patientAppointmentsMap.get(app.user_id).push(app);
  }

  // Helper: fuzzy match by ±1 day
  function isWithinOneDay(a, b) {
    const diff = Math.abs(new Date(a) - new Date(b));
    return diff <= 86400000;
  }

  for (const [userId, apps] of patientAppointmentsMap) {
    const patient = patientsRes.data.find(p => p.id === userId);
    if (!patient) continue;

    // Check if at least one of this patient's appointments has matching prescription or billing
    const hasMatch = apps.some(app => {
      const appDate = new Date(app.date);

      const prescMatch = prescriptions.some(p =>
        p.user_id === userId &&
        p.last_updated && isWithinOneDay(p.last_updated, appDate)
      );

      const billingMatch = billings.some(b =>
        b.user_id === userId &&
        b.due_date && isWithinOneDay(b.due_date, appDate)
      );

      return prescMatch || billingMatch;
    });

    if (!hasMatch) continue; // ❌ Skip patient if no match

    // ✅ Show patient as a list item
    const latestApp = apps[apps.length - 1];
    const time12Hr = formatTimeTo12Hr(latestApp.time);

    const div = document.createElement('div');
    div.className = 'appointment';
    div.style.cursor = 'pointer';
    div.onclick = () => loadPatientDetails(userId, apps);

    div.innerHTML = `
      <strong>${patient.full_name}</strong><br>
    `;

    list.appendChild(div);
  }

  finishLoadingBar();
}

async function loadPatientDetails(userId, appointments) {
  const content = document.getElementById('details-content');
  const title = document.getElementById('details-title');
  content.innerHTML = '';
  showPage('details', { manageMode: true }); // hide the patient list

  // Fetch patient, prescriptions, and billings
  const [patientRes, prescRes, billingRes] = await Promise.all([
    supabase.from('patients').select('full_name, address').eq('id', userId).single(),
    supabase.from('prescriptions').select('*').eq('user_id', userId),
    supabase.from('billings').select('*').eq('user_id', userId)
  ]);

  if (patientRes.error || prescRes.error || billingRes.error) {
    content.innerHTML = 'Error loading details.';
    return;
  }

  const patient = patientRes.data;
  const prescriptions = prescRes.data;
  const billings = billingRes.data;

  // 🟣 Add patient header + back button
  title.innerHTML = `
  <div style="text-align: left; font-size: 0.95rem; line-height: 1.4;">
    <strong style="font-size: 1rem;">${patient.full_name}</strong><br>
    <small style="font-size: 0.85rem;">${patient.address || 'No address provided'}</small><br>
    <button class="sort-button" style="margin-top: 1em;" onclick="showPage('details')">← Back</button>
  </div>
  `;


  // 🔄 Helper for fuzzy date matching
  function isWithinOneDay(a, b) {
    const diff = Math.abs(new Date(a) - new Date(b));
    return diff <= 86400000;
  }

  for (const app of appointments) {
    const time12Hr = formatTimeTo12Hr(app.time);
    const appDate = new Date(app.date);

    const matchedPrescriptions = prescriptions.filter(p =>
      p.last_updated && isWithinOneDay(p.last_updated, appDate)
    );

    const matchedBillings = billings.filter(b =>
      b.due_date && isWithinOneDay(b.due_date, appDate)
    );

    const div = document.createElement('div');
    div.className = 'completed-entry';
    div.style.display = 'grid';
    div.style.gridTemplateColumns = '1fr 1fr 1fr';
    div.style.gap = '1em';
    div.style.marginTop = '1.5em';

    div.innerHTML = `
      <div>
        <strong>Date:</strong><br>${app.date}<br><br>
        <strong>Time:</strong><br>${time12Hr}<br><br>
        <strong>Reason:</strong><br>${app.reason}
      </div>
      <div>
        ${matchedPrescriptions.length
          ? matchedPrescriptions.map(p => `<div><strong>${p.name}</strong><br>${p.details}</div>`).join('<br>')
          : 'No prescription'}
      </div>
      <div>
        ${matchedBillings.length
          ? matchedBillings.map(b => `<div><strong>${b.title}</strong><br>₱${b.amount}</div>`).join('<br>')
          : 'No billing'}
      </div>
    `;

    content.appendChild(div);
  }
}

// Manage Patient
async function managePatient(app) {
  selectedAppointment = app;
  const { name, address } = await getPatientInfo(app.user_id);
  const time12Hr = formatTimeTo12Hr(app.time);
  const today = new Date().toISOString().split('T')[0];

  document.getElementById('details-title').innerHTML = `
    <div style="text-align: left; font-size: 0.95rem; line-height: 1.4;">
      ${name}<br>
      <small style="font-size: 0.85rem;">${address}</small><br>
      <strong>Date:</strong> ${app.date}<br>
      <strong>Time:</strong> ${time12Hr}<br>
      <strong>Reason:</strong> ${app.reason}
    </div>
  `;

  document.getElementById('details-content').innerHTML = `
    <div class="manage-columns">
      <div class="column">
        <h3>Prescription</h3>
        <label>Doctor's Name</label>
        <input type="text" id="presc-name" />
        <label>Prescription Details</label>
        <textarea id="presc-details"></textarea>
      </div>
      <div class="column">
        <h3>Billing</h3>
        <label>Billing Title</label>
        <input type="text" id="billing-title" />
        <label>Billing Amount</label>
        <input type="number" id="billing-amount" />
        <label>Due Date</label>
        <input type="date" id="billing-due" min="${today}" />
      </div>
    </div>
    <div style="margin-top: 1em;">
      <button class="sort-button" onclick="submitManagement()">Submit & Complete</button>
      <button class="sort-button" onclick="showPage('accommodated')">Back</button>
    </div>
  `;

  showPage('details', { manageMode: true });
}

// Submit Management
async function submitManagement() {
  const userId = selectedAppointment.user_id;
  const appointmentId = selectedAppointment.id;

  const prescName = document.getElementById('presc-name').value.trim();
  const prescDetails = document.getElementById('presc-details').value.trim();
  const billingTitle = document.getElementById('billing-title').value.trim();
  const billingAmount = document.getElementById('billing-amount').value.trim();
  const billingDue = document.getElementById('billing-due').value.trim();

  const anyEmpty = !prescName || !prescDetails || !billingTitle || !billingAmount || !billingDue;
  if (anyEmpty && !confirm("Some fields are empty. Submit anyway with null values?")) return;

  const presc = {
    user_id: userId,
    name: prescName || null,
    details: prescDetails || null,
    icon: '💊',
    color: 'blue'
  };

  const billing = {
    user_id: userId,
    title: billingTitle || null,
    amount: billingAmount ? parseFloat(billingAmount) : null,
    due_date: billingDue || null,
    status: 'unpaid',
    description: `Billing for service on ${selectedAppointment.date}`
  };

  const [prescRes, billRes, apptRes] = await Promise.all([
    supabase.from('prescriptions').insert([presc]),
    supabase.from('billings').insert([billing]),
    supabase.from('appointments').update({ status: 'completed' }).eq('id', appointmentId)
  ]);

  if (prescRes.error || billRes.error || apptRes.error) {
    alert('Failed to complete appointment.');
    console.error(prescRes.error, billRes.error, apptRes.error);
  } else {
    alert('Appointment completed.');
    showPage('accommodated');
  }
}

// Auto-refresh requests
setInterval(() => {
  const current = document.querySelector('.page:not([style*="display: none"])');
  if (current?.id === 'requests') loadAppointments();
}, 10000);

// Initial
loadClinicName();
showPage('requests');

// Expose to HTML
window.showPage = showPage;
window.managePatient = managePatient;
window.submitManagement = submitManagement;
window.confirmAndApprove = confirmAndApprove;
window.confirmAndDecline = confirmAndDecline;
window.updateAppointmentStatus = updateAppointmentStatus;
