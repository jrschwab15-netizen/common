import { useEffect, useState } from "react";
import { supabase } from "./lib";

type Authority = { id: string; authority_name: string; destination_url: string };

export default function IssueAuthorityContacts({ publicId }: { publicId: string }) {
  const [contacts, setContacts] = useState<Authority[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.rpc("case_authority_contacts", { p_public_id: publicId }).then(({ data, error }) => {
      if (!active) return;
      if (error) setFailed(true);
      else setContacts(data);
    });
    return () => { active = false; };
  }, [publicId]);

  return <section aria-label="Official reporting contacts">
    <h2>Responsible authority</h2>
    {failed ? <p role="status">Official reporting contacts could not be loaded.</p>
      : contacts === null ? <p role="status">Loading official reporting contacts…</p>
        : contacts.length === 0 ? <p>No reporting contact has been verified for this issue.</p>
          : <ul>{contacts.map(contact => <li key={contact.id}>
            <a href={contact.destination_url} rel="noreferrer">{contact.authority_name} official reporting page</a>
          </li>)}</ul>}
  </section>;
}
