import { supabase, clinicId } from './db.js';

let selectedAppointment = null;
let sortDesc = true;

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
  const list = document.getElementById('appointments-list');
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('status', 'pending')
    .order('created_at', { ascending: !sortDesc });

  if (error) return (list.innerHTML = 'Error loading data.');

  list.innerHTML = '';

  for (const app of data) {
    const name = await getPatientName(app.user_id);
    const div = document.createElement('div');
    div.className = 'appointment';
    div.innerHTML = `
      <strong>${name}</strong><br>
      Date: ${app.date}<br>
      Time: ${app.time}<br>
      Reason: ${app.reason}<br>
      <button onclick="updateAppointmentStatus('${app.id}', 'approved')">Approve</button>
      <button onclick="updateAppointmentStatus('${app.id}', 'declined')">Decline</button>
    `;
    list.appendChild(div);
  }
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
  const list = document.getElementById('accommodated-list');

  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('clinic_id', clinicId)
    .eq('status', 'approved')
    .order('created_at', { ascending: !sortDesc });

  if (error) return (list.innerHTML = 'Error loading data.');

  list.innerHTML = '';
  for (const app of data) {
    const name = await getPatientName(app.user_id);
    const div = document.createElement('div');
    div.className = 'patient';
    div.innerHTML = `
      <strong>${name}</strong> (${app.date} @ ${app.time})<br>
      <button onclick='managePatient(${JSON.stringify(app)})'>Manage</button>
    `;
    list.appendChild(div);
  }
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

showPage('requests');

setInterval(() => {
  const current = document.querySelector('.page:not([style*="display: none"])');
  if (current?.id === 'requests') loadAppointments();
}, 30000);
