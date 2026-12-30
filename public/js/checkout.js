const cart = JSON.parse(localStorage.getItem("aira_cart") || "[]");
const giftPending = JSON.parse(localStorage.getItem("aira_gift_pending") || "null");

const giftCheck = document.getElementById("co-gift");
const giftMsgBox = document.getElementById("co-gift-msg");
let paymentConfig = null;

if (giftPending && giftPending.gift) {
  giftCheck.checked = true;
  giftMsgBox.style.display = "block";
  giftMsgBox.value = giftPending.msg || "";
}

giftCheck.addEventListener("change", () => {
  giftMsgBox.style.display = giftCheck.checked ? "block" : "none";
  renderSummary();
});

function renderSummary() {
  const box = document.getElementById("co-items");
  if (!cart.length) {
    box.innerHTML = `<p style="color:var(--muted);">Your cart is empty. <a href="/shop.html">Go to shop</a>.</p>`;
    document.getElementById("co-total").textContent = "Rs. 0";
    return;
  }

  let total = 0;
  box.innerHTML = cart
    .map((item) => {
      total += item.price * item.quantity;
      return `
        <div style="display:flex; justify-content:space-between; margin-bottom:0.75rem; font-size:0.92rem;">
          <div>
            <strong>${item.name}</strong> (x${item.quantity})<br/>
            <small style="color:var(--muted);">${item.variant || ""} ${item.custom_name ? "• " + item.custom_name : ""}</small>
          </div>
          <strong>Rs. ${(item.price * item.quantity).toLocaleString()}</strong>
        </div>`;
    })
    .join("");

  if (giftCheck.checked) {
    total += 250;
    box.innerHTML += `<div style="display:flex; justify-content:space-between; color:var(--gold); font-size:0.9rem;"><span>Gift Packing &amp; Card</span><span>Rs. 250</span></div>`;
  }

  document.getElementById("co-total").textContent = `Rs. ${total.toLocaleString()}`;
}

function updatePaymentDetails() {
  if (!paymentConfig) return;
  const method = document.getElementById("co-payment").value;
  const nameEl = document.getElementById("pay-name");
  const numEl = document.getElementById("pay-number");
  const noteEl = document.getElementById("pay-note");

  if (method === "JazzCash") {
    nameEl.textContent = paymentConfig.jazzcashName || "AIRA STUDIO";
    numEl.textContent = paymentConfig.jazzcashAccount || "Not set by admin yet";
  } else {
    nameEl.textContent = paymentConfig.easypaisaName || "AIRA STUDIO";
    numEl.textContent = paymentConfig.easypaisaAccount || "Not set by admin yet";
  }
  noteEl.textContent = paymentConfig.paymentNote || "Please send payment and enter your Transaction ID.";
}

async function loadPaymentConfig() {
  try {
    const res = await fetch("/api/config");
    paymentConfig = await res.json();
    updatePaymentDetails();
  } catch (e) {
    paymentConfig = {
      easypaisaName: "AIRA STUDIO", easypaisaAccount: "Not set by admin yet",
      jazzcashName: "AIRA STUDIO", jazzcashAccount: "Not set by admin yet",
      paymentNote: "Please send payment and enter your Transaction ID."
    };
    updatePaymentDetails();
  }
}

document.getElementById("co-payment").addEventListener("change", updatePaymentDetails);

document.getElementById("checkout-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = document.getElementById("checkout-error");
  errEl.textContent = "";
  if (!cart.length) {
    errEl.textContent = "Your cart is empty.";
    return;
  }

  const payload = {
    customer_name: document.getElementById("co-name").value,
    phone: document.getElementById("co-phone").value,
    city: document.getElementById("co-city").value,
    address: document.getElementById("co-address").value,
    customer_location: document.getElementById("co-location").value,
    gift_packing: giftCheck.checked,
    gift_message: giftMsgBox.value,
    payment_method: document.getElementById("co-payment").value,
    transaction_id: document.getElementById("co-tx").value,
    items: cart
  };

  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to place order.");

    localStorage.removeItem("aira_cart");
    localStorage.removeItem("aira_gift_pending");

    document.querySelector("main").innerHTML = `
      <div style="max-width:620px; margin:2rem auto; background:#fff; padding:2.5rem; border-radius:24px; text-align:center; border:1px solid var(--gold-light); box-shadow:var(--shadow);">
        <h1 style="margin-bottom:0.5rem;">Order Confirmed</h1>
        <p style="color:var(--muted); margin-bottom:1.25rem;">Thank you! Your order has been received. We will verify your payment and process it soon.</p>
        <div style="background:var(--blush); padding:1rem; border-radius:14px; margin-bottom:1rem; text-align:left;">
          <div><strong>Order Code:</strong> ${data.order_code}</div>
          <div><strong>Payment Method:</strong> ${data.payment_method || payload.payment_method}</div>
          <div><strong>Transaction ID:</strong> ${payload.transaction_id}</div>
          <div><strong>Total Payable:</strong> Rs. ${Number(data.total_amount).toLocaleString()}</div>
        </div>
        <p style="color:var(--muted); font-size:0.92rem; margin-bottom:1.25rem;">Save your Order Code for reference.</p>
        <a href="/" class="btn btn-primary">Back to Home</a>
      </div>
    `;
  } catch (err) {
    errEl.textContent = err.message;
  }
});

renderSummary();
loadPaymentConfig();
