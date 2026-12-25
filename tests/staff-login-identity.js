// Pure login-identity helpers shared by the Owner/Staff authentication tests.
// No Firebase access, credential storage, or side effects.
export function attendanceLoginEmail(value) {
  const login = String(value ?? '').trim();
  return /^staff-[a-f0-9]{16}$/i.test(login)
    ? login.toLowerCase() + '@staff.vighnaharta.invalid'
    : login;
}
