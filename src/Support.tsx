import {useState,type FormEvent} from "react";
import {api} from "./lib";

export default function Support() {
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const node=event.currentTarget;
    setPending(true);
    setMessage("");
    try {
      await api("support-request",Object.fromEntries(new FormData(node)));
      node.reset();
      setMessage("Your private request was received.");
    } catch(error) { setMessage((error as Error).message); }
    finally { setPending(false); }
  }
  return <section className="page narrow">
    <h1>Contact Common</h1>
    <p>Common is an independent public reporting platform. Use this form for support or to request removal of identifying information from a public report.</p>
    <form onSubmit={event=>void submit(event)}>
      <label>Request type <select name="kind"><option value="support">Support</option><option value="takedown">Takedown request</option></select></label>
      <label>Public report link (optional) <input name="report_url" type="url" maxLength={1000} /></label>
      <label>Email for a reply (optional) <input name="email" type="email" maxLength={254} /></label>
      <label>What should Common review? <textarea name="description" maxLength={2000} required /></label>
      <button disabled={pending}>Send private request</button>
    </form>
    {message&&<p role="status">{message}</p>}
  </section>;
}
