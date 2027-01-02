export function notifyOwner(inbox, mail, text) {
  inbox.push({ to: mail.owner, text })
}
