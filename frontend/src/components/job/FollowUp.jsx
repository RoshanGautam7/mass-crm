import { api } from '../../lib/api.js';
import { toast } from '../Toast.jsx';
import Badge from '../Badge.jsx';
import Button from '../Button.jsx';

const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
const when = (days) => (days > 1 ? `in ${plural(days)}` : days === 1 ? 'tomorrow' : days === 0 ? 'today' : `${plural(-days)} overdue`);

// One follow-up: what it is for, when it is due, and who followed up and when.
// followUp is one of job.followUps, or nothing when that date was never set.
export default function FollowUp({ followUp, label, canFollowUp, onChange }) {
  if (!followUp) {
    return <p className="rounded-lg bg-surface p-3 text-sm text-slate-600">No date is set for the {label}, so there is nothing to follow up. Edit the shipment to add the date.</p>;
  }

  async function mark() {
    try {
      await api(`/reminders/${followUp.id}/follow-up`, { method: 'POST' });
      toast('success', 'Marked as followed up.');
      onChange();
    } catch {
      // The error is already shown as a toast.
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-3 text-sm">
      <div>
        <div className="font-medium">Follow up the {label}</div>
        <div className="text-xs text-slate-600">Expected on {followUp.dueDate}{followUp.followedUp ? '' : `, ${when(followUp.daysUntil)}`}</div>
        {followUp.followedUp && (
          <div className="mt-1 text-xs text-slate-600">
            Followed up by <span className="font-medium">{followUp.followedUpBy || 'someone'}</span> on {new Date(followUp.followedUpAt).toLocaleString()}
          </div>
        )}
      </div>
      {followUp.followedUp ? (
        <Badge tone="success">Followed up</Badge>
      ) : (
        <div className="flex items-center gap-2">
          <Badge tone={followUp.daysUntil < 0 ? 'danger' : 'warning'}>Not followed up yet</Badge>
          {canFollowUp && <Button className="py-1.5" onClick={mark}>Mark as followed up</Button>}
        </div>
      )}
    </div>
  );
}
