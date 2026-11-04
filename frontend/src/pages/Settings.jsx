import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from '../components/Toast.jsx';
import BackupStatus from '../components/BackupStatus.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import ListInput from '../components/ListInput.jsx';
import CheckboxGroup from '../components/CheckboxGroup.jsx';
import TimeInput from '../components/TimeInput.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9 -]{5,14}$/;

const TESTS = { Email: 'email', WhatsApp: 'whatsapp', SMS: 'sms' };

export default function Settings() {
  const [items, setItems] = useState([]);
  const [edits, setEdits] = useState({});
  const [testTo, setTestTo] = useState({});
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(null);
  const sendingRef = useRef(null);

  const [roleNames, setRoleNames] = useState([]);

  useEffect(() => {
    api('/settings').then(setItems).catch(() => {});
    // Roles become one click recipients, meaning everyone who has that role. If this person cannot see roles, the buttons just do not show.
    api('/roles', { quiet: true }).then((list) => setRoleNames(list.filter((r) => !r.isSuperAdmin).map((r) => r.name))).catch(() => {});
  }, []);

  // Settings that get a proper control instead of a plain text box.
  const widgets = {
    'reminder.recipients': {
      wide: true,
      render: (value, set) => (
        <ListInput
          value={value}
          onChange={set}
          placeholder="For example manager@massgroup.com"
          check={(entry) => (EMAIL.test(entry) ? null : 'Enter a full email address, like name@company.com. For everyone with a role, use the buttons below.')}
          suggestions={roleNames}
          suggestionsLabel="Add everyone with the role:"
        />
      ),
    },
    'reminder.channels': {
      wide: true,
      render: (value, set) => (
        <CheckboxGroup
          value={value}
          onChange={set}
          options={[
            { value: 'email', label: 'Email', hint: 'Needs the email details above' },
            { value: 'whatsapp', label: 'WhatsApp', hint: 'Needs a provider key below' },
            { value: 'sms', label: 'SMS', hint: 'Needs the Sparrow token below' },
          ]}
        />
      ),
    },
    'reminder.phones': {
      wide: true,
      render: (value, set) => (
        <ListInput
          value={value}
          onChange={set}
          placeholder="For example 9841234567"
          check={(entry) => (PHONE.test(entry) ? null : 'Enter a phone number using digits only, like 9841234567. A + at the start is fine.')}
        />
      ),
    },
    'reminder.time': { render: (value, set) => <TimeInput value={value} onChange={set} presets={['09:00', '10:00', '11:00']} /> },
    'backup.time': { render: (value, set) => <TimeInput value={value} onChange={set} presets={['01:00', '02:00', '03:00']} /> },
  };

  const groups = [...new Set(items.map((i) => i.group))];

  async function save() {
    if (Object.keys(edits).length === 0) return toast('info', 'You have not changed anything.');
    setBusy(true);
    try {
      const data = await api('/settings', { method: 'PUT', body: edits });
      setItems(data.settings);
      setEdits({});
      toast('success', 'Settings saved.');
    } catch {
      // The error is already shown as a toast.
    } finally {
      setBusy(false);
    }
  }

  // Runs one send at a time. While it runs, every send button is locked and the pressed one says Sending.
  // The ref stops a very fast second click, before the screen has had time to lock the button.
  async function whileSending(key, action) {
    if (sendingRef.current) return;
    // A test uses what is saved, not what is typed. Say so, instead of testing the old values by surprise.
    if (Object.keys(edits).length > 0) {
      return toast('warning', 'You have changes that are not saved yet. Press Save changes (top right) first, because the test uses what is saved.');
    }
    sendingRef.current = key;
    setSending(key);
    try {
      await action();
    } catch {
      // The error is already shown as a toast.
    } finally {
      sendingRef.current = null;
      setSending(null);
    }
  }

  const sendNow = () => whileSending('reminders', async () => {
    const res = await api('/reminders/run-now', { method: 'POST' });
    if (res.reminders + res.billing === 0) return toast('info', 'Nothing needs a reminder today, so nothing was sent.');
    const problems = res.errors.length ? ` ${res.errors.length} could not be sent: ${res.errors[0].message}` : '';
    toast(res.errors.length ? 'warning' : 'success', `Sent ${res.sent} message${res.sent === 1 ? '' : 's'}.${problems}`);
  });

  const sendTest = (group) => whileSending(group, async () => {
    const res = await api(`/settings/test/${TESTS[group]}`, { method: 'POST', body: { to: testTo[group] || '' } });
    toast('success', res.message);
  });

  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <button type="button" disabled={busy} onClick={save} className="rounded-lg bg-primary px-5 py-2 font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
          Save changes
        </button>
      </div>
      <p className="mb-6 text-sm text-slate-600">Saved passwords and keys are kept encrypted and are never shown again. Leave a secret box empty to keep what is saved.</p>

      {groups.map((group) => (
        <section key={group} className="mb-6 rounded-xl border border-slate-200 p-5">
          <h2 className="mb-4 font-semibold text-primary">{group}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {items.filter((i) => i.group === group).map((item) => {
              const value = edits[item.key] ?? (item.secret ? '' : item.value);
              const set = (v) => setEdits({ ...edits, [item.key]: v });
              const widget = widgets[item.key];
              const title = (
                <span className="mb-1 flex items-center gap-2 text-sm font-medium">
                  {item.label}
                  {item.secret && item.isSet && <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs text-success">✓ Saved</span>}
                </span>
              );
              // Fields with buttons inside are not wrapped in a label, or a click would hit the wrong control.
              if (widget) {
                return <div key={item.key} className={widget.wide ? 'sm:col-span-2' : ''}>{title}{widget.render(value, set)}</div>;
              }
              const props = {
                autoComplete: 'off',
                className: 'w-full rounded-lg border border-slate-300 px-3 py-2',
                placeholder: item.secret && item.isSet ? 'Type to replace' : '',
                value,
                onChange: (e) => set(e.target.value),
              };
              return (
                <label key={item.key} className="block">
                  {title}
                  {item.secret ? <PasswordInput {...props} /> : <input type="text" {...props} />}
                </label>
              );
            })}
          </div>
          {group === 'Backups' && <BackupStatus refreshKey={items.find((i) => i.key === 'backup.dir')?.value} />}
          {group === 'Reminders' && (
            <div className="mt-4">
              <button type="button" onClick={sendNow} disabled={sending !== null} className="rounded-lg border border-secondary px-4 py-2 text-sm font-medium text-secondary hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60">
                {sending === 'reminders' ? 'Sending...' : 'Send reminders now'}
              </button>
              <span className="ml-3 text-xs text-slate-500">Save your changes first. A new send time takes effect straight away.</span>
            </div>
          )}
          {TESTS[group] && (
            <div className="mt-4 flex gap-2">
              <input
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder={group === 'Email' ? 'Send test to this email' : 'Send test to this phone number'}
                value={testTo[group] || ''}
                onChange={(e) => setTestTo({ ...testTo, [group]: e.target.value })}
              />
              <button type="button" onClick={() => sendTest(group)} disabled={sending !== null} className="rounded-lg border border-secondary px-4 py-2 text-sm font-medium text-secondary hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60">
                {sending === group ? 'Sending...' : 'Send test message'}
              </button>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
