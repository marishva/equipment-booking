window.API = (() => {
  async function req(path, opts = {}) {
    const res = await fetch('/api' + path, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const e = new Error(data?.error || `HTTP ${res.status}`);
      e.status = res.status;
      e.payload = data;
      throw e;
    }
    return data;
  }
  const post = (p, b) => req(p, { method: 'POST', body: JSON.stringify(b) });
  const put  = (p, b) => req(p, { method: 'PUT',  body: JSON.stringify(b) });
  const del  = (p)    => req(p, { method: 'DELETE' });

  return {
    employees:       ()      => req('/employees'),
    createEmployee:  (b)     => post('/employees', b),
    updateEmployee:  (id, b) => put(`/employees/${id}`, b),
    deleteEmployee:  (id)    => del(`/employees/${id}`),
    restoreEmployee: (b)     => post('/employees/restore', b),

    equipment:       ()      => req('/equipment'),

    requests:        ()      => req('/requests'),
    createRequest:   (b)     => post('/requests', b),
    updateRequest:   (id, b) => put(`/requests/${id}`, b),
    deleteRequest:   (id)    => del(`/requests/${id}`),
    restoreRequest:  (b)     => post('/requests/restore', b),
  };
})();