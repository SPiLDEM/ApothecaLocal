import { supabase, clinicId } from './db.js';

let selectedAppointment = null;
let sortDesc = true;

// Progress bar functions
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

// Load and display clinic name from the database
async function loadClinicName() {
  const heading = document.getElementById('clinic-name');

  const { data, error } = await supabase
    .from('clinics')
    .select('name')
    .eq('id', clinicId)
    .single();

  if (error || !data) {
    console.error('Failed to load clinic name:', error);
    heading.innerText = 'Clinic Name Unavailable';
  } else {
    heading.innerText = data.name;
  }
}

// Helper to convert 24-hr time string to 12-hr format
function formatTimeTo12Hr(timeStr) {
  if (!timeStr) return '';
  const [hourStr, minuteStr] = timeStr.split(':');
  let hour = parseInt(hourStr, 10);
  const minute = minuteStr || '00';

  const ampm = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12;
  if (hour === 0) hour = 12;

  return `${hour}:${minute} ${ampm}`;
}

function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
  document.getElementById(page).style.display = 'block';
  if (page === 'requests') loadAppointments();
  if (page === 'accommodated') loadApprovedPatients();
}

document.getElementById('sort-toggle').addEventListener('click', () => {
  sortDesc = !sortDesc;
  document.getElementById('sort-toggle').innerText = sortDesc ? 'Sort: Recent First' : 'Sort: Oldest First';
  loadAppointments();
  loadApprovedPatients();
});

async function getPatientName(user_id) {
  const { data, error } = await supabase
    .from('patients')
    .select('full_name')
    .eq('id', user_id)
    .single();

  return error ? 'Unknown Patient' : data.full_name;
}

async function loadAppointments() {
  startLoadingBar();

  const list = document.getElementById('appointments-list');
  list.classList.add('loading');

  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('status', 'pending')
    .order('created_at', { ascending: !sortDesc });

  if (error) {
    list.innerHTML = 'Error loading data.';
    list.classList.remove('loading');
    finishLoadingBar();
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const app of data) {
    const name = await getPatientName(app.user_id);
    const time12Hr = formatTimeTo12Hr(app.time);
    const div = document.createElement('div');
    div.className = 'appointment';
    div.innerHTML = `
      <strong>${name}</strong><br>
      Date: ${app.date}<br>
      Time: ${time12Hr}<br>
      Reason: ${app.reason}<br>
      <button onclick="approveAppointment('${app.id}')">Approve</button>
      <button onclick="confirmAndDecline('${app.id}')">Decline</button>
    `;
    fragment.appendChild(div);
  }

  list.replaceChildren(fragment);
  list.classList.remove('loading');
  finishLoadingBar();
}

function confirmAndDecline(appointmentId) {
  const confirmed = confirm("Are you sure you want to decline this appointment?");
  if (confirmed) {
    updateAppointmentStatus(appointmentId, 'declined');
  }
}

async function approveAppointment(appointmentId) {
  await updateAppointmentStatus(appointmentId, 'approved');
}

async function updateAppointmentStatus(id, status) {
  const { error } = await supabase
    .from('appointments')
    .update({ status })
    .eq('id', id);

  if (!error) loadAppointments();
  else alert('Failed to update status.');
}

async function loadApprovedPatients() {
  startLoadingBar();

  const list = document.getElementById('accommodated-list');

  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('status', 'approved')
    .order('created_at', { ascending: !sortDesc });

  if (error) {
    list.innerHTML = 'Error loading data.';
    finishLoadingBar();
    return;
  }

  list.innerHTML = '';
  for (const app of data) {
    const name = await getPatientName(app.user_id);
    const time12Hr = formatTimeTo12Hr(app.time);
    const div = document.createElement('div');
    div.className = 'patient';
    div.innerHTML = `
      <strong>${name}</strong> (${app.date} @ ${time12Hr})<br>
      <button onclick='managePatient(${JSON.stringify(app)})'>Manage</button>
    `;
    list.appendChild(div);
  }

  finishLoadingBar();
}

function managePatient(app) {
  selectedAppointment = app;
  document.getElementById('details-title').innerText = `Manage: Appointment ${app.date} @ ${app.time}`;
  document.getElementById('details-content').innerHTML = `
    <label>Prescription Name</label>
    <input type="text" id="presc-name" />

    <label>Prescription Details</label>
    <textarea id="presc-details"></textarea>

    <label>Billing Title</label>
    <input type="text" id="billing-title" />

    <label>Billing Amount</label>
    <input type="number" id="billing-amount" />

    <label>Due Date</label>
    <input type="date" id="billing-due" />

    <button onclick="submitManagement()">Submit & Complete</button>
  `;
  showPage('details');
}

async function submitManagement() {
  const userId = selectedAppointment.user_id;
  const appointmentId = selectedAppointment.id;

  const presc = {
    user_id: userId,
    name: document.getElementById('presc-name').value,
    details: document.getElementById('presc-details').value,
    icon: '💊',
    color: 'blue'
  };

  const billing = {
    user_id: userId,
    title: document.getElementById('billing-title').value,
    amount: parseFloat(document.getElementById('billing-amount').value),
    due_date: document.getElementById('billing-due').value,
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
    alert('Appointment marked as completed.');
    showPage('accommodated');
  }
}

// Run on page load
loadClinicName();
showPage('requests');

setInterval(() => {
  const current = document.querySelector('.page:not([style*="display: none"])');
  if (current?.id === 'requests') loadAppointments();
}, 10000);

// Expose functions called by HTML onclick
window.showPage = showPage;
window.updateAppointmentStatus = updateAppointmentStatus;
window.confirmAndDecline = confirmAndDecline;
window.approveAppointment = approveAppointment;
window.managePatient = managePatient;
window.submitManagement = submitManagement;
