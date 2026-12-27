/* The enquiry form: checks the two fields we need, sends the form to the enquiry
   function, and tells the visitor what happened. */
(() => {
  const form = document.getElementById('enquiry-form');
  if (!form) return;
  const sent = document.getElementById('enquiry-sent');
  const button = document.getElementById('enquiry-send');
  const problem = document.getElementById('enquiry-problem');
  const NEEDED = { company: 'Enter your company name.', email: 'Enter a work email we can reply to, such as name@company.com.' };
  const REASONS = {
    too_many: 'You have sent several enquiries in the last hour. Try again later, or email ' + SITE.email + '.',
    too_long: 'One of the answers is too long. Shorten it and send again.',
  };
  const FAILED = 'Your enquiry was not sent. Check your connection and try again, or email ' + SITE.email + '.';

  function fail(text, name) {
    problem.textContent = text;
    if (name && form.elements[name]) { form.elements[name].setAttribute('aria-invalid', 'true'); form.elements[name].focus(); }
  }

  form.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); problem.textContent = ''; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    problem.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    for (const name of Object.keys(NEEDED)) {
      const field = form.elements[name];
      if (field.value.trim().length < 2 || !field.checkValidity()) { fail(NEEDED[name], name); return; }
    }
    data.page = location.pathname;
    button.disabled = true;
    button.textContent = 'Sending';
    try {
      const res = await fetch(SITE.enquiryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SITE.publicKey, Authorization: 'Bearer ' + SITE.publicKey },
        body: JSON.stringify(data),
      });
      const out = await res.json().catch(() => ({}));
      if (out.ok) { form.hidden = true; sent.hidden = false; sent.focus(); form.reset(); }
      else if (out.reason === 'missing') fail(NEEDED[out.field] || FAILED, out.field);
      else fail(REASONS[out.reason] || FAILED, out.field);
    } catch (err) {
      fail(FAILED);
    } finally {
      button.disabled = false;
      button.textContent = 'Send enquiry';
    }
  });

  document.getElementById('enquiry-again').addEventListener('click', () => { sent.hidden = true; form.hidden = false; form.elements.company.focus(); });
})();
