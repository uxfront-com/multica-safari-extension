// The first proof: can the native part read the saved sign-in from inside Safari?
// The native part's reply never holds the token, only whether it found one.
const status = document.getElementById("status");

try {
  // Safari ignores the application id, and always asks this extension's own native part.
  const reply = await browser.runtime.sendNativeMessage("com.uxfront.multica-review", {
    op: "checkSignIn",
  });
  status.textContent = reply.ok ? "Sign-in found" : `${reply.code}: ${reply.message}`;
} catch (error) {
  status.textContent = `native_part_unreachable: ${error.message}`;
}
