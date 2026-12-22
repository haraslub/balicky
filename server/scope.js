export function scopeForEmail(email, ownerEmail, family = []) {
  if (!email || email === ownerEmail) return { admin: true, email: email || null };
  const member = family.find((m) =>
    m.emails.some((address) => address.toLowerCase() === email.toLowerCase()),
  );
  return { admin: false, email, owner: member?.name || null };
}

export function canViewParcel(scope, parcel) {
  return !!(parcel && (scope.admin || (scope.owner && (parcel.owner === scope.owner || parcel.sharedWith?.includes(scope.owner)))));
}
