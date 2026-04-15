import { initializeApp } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-app.js";
import { getDatabase, ref, set, update, get } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-database.js";

const firebaseConfig = {
    apiKey: "AIzaSyD-oPRRgeGfR3WrbjR7pUTpnbjNpU20Wa0",
    authDomain: "posmini-701b0.firebaseapp.com",
    databaseURL: "https://posmini-701b0-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "posmini-701b0",
    storageBucket: "posmini-701b0.appspot.com",
    messagingSenderId: "1066807592145",
    appId: "1:1066807592145:web:a3583ca77c288d82f431f0"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let cart = {};
let currentOrderId = 1;

const barcodeInput = document.getElementById("barcodeInput");
const cartItemsEl = document.getElementById("cartItems");
const totalPriceEl = document.getElementById("totalPrice");
const orderIdEl = document.getElementById("orderId");
const noteEl = document.getElementById("note");

async function init() {
    const snap = await get(ref(db, "currentOrderId"));
    currentOrderId = snap.exists() ? snap.val() : 1;
    orderIdEl.innerText = currentOrderId;

    const orderSnap = await get(ref(db, `orders/${currentOrderId}`));
    if(orderSnap.exists() && orderSnap.val().items) {
        cart = orderSnap.val().items;
        renderCart();
    }
    barcodeInput.focus();
}

// THÊM MÓN - Bổ sung tham số stock để kiểm tra
window.addItem = async (id, name, price, stock) => {
    let currentQtyInCart = cart[id] ? cart[id].qty : 0;

    // KIỂM TRA: Nếu thêm 1 cái nữa mà vượt quá kho thì chặn lại
    if (currentQtyInCart + 1 > stock) {
        alert(`❌ Không thể thêm! Sản phẩm "${name}" chỉ còn ${stock} món trong kho.`);
        return;
    }

    if(!cart[id]) {
        cart[id] = { name: name, price: price, qty: 1 };
    } else {
        cart[id].qty++;
    }
    renderCart();
    await update(ref(db, `orders/${currentOrderId}/items`), cart);
};

// TĂNG GIẢM SL - Bổ sung kiểm tra kho khi bấm nút (+)
window.changeQty = async (id, d) => {
    if (d > 0) { // Nếu là lệnh tăng số lượng
        const pSnap = await get(ref(db, `products/${id}`));
        if (pSnap.exists()) {
            const stock = pSnap.val().stock || 0;
            if (cart[id].qty + 1 > stock) {
                alert(`❌ Trong kho chỉ còn ${stock} sản phẩm!`);
                return;
            }
        }
    }

    cart[id].qty += d;
    if(cart[id].qty <= 0) delete cart[id];
    renderCart();
    await update(ref(db, `orders/${currentOrderId}/items`), cart);
};

function renderCart() {
    cartItemsEl.innerHTML = "";
    let total = 0;
    for(let id in cart) {
        let item = cart[id];
        let lineTotal = item.price * item.qty;
        total += lineTotal;
        cartItemsEl.innerHTML += `
            <div class="cart-item">
                <div>
                    <div style="font-weight:bold">${item.name}</div>
                    <div style="color:#ffcc00">${lineTotal.toLocaleString()}đ</div>
                </div>
                <div class="qty-controls">
                    <button onclick="changeQty('${id}',-1)">-</button>
                    <span style="margin:0 15px">${item.qty}</span>
                    <button onclick="changeQty('${id}',1)">+</button>
                </div>
            </div>`;
    }
    totalPriceEl.innerText = total.toLocaleString();
}

barcodeInput.addEventListener("keypress", async (e) => {
    if(e.key === "Enter") {
        const val = barcodeInput.value.trim();
        if(!val) return;

        try {
            const productSnap = await get(ref(db, 'products/' + val));
            if(productSnap.exists()) {
                const product = productSnap.val();
                // Truyền cả số lượng tồn kho (product.stock) vào hàm addItem
                window.addItem(val, product.name, product.price, product.stock || 0);
            } else {
                alert("Sản phẩm không tồn tại!");
            }
        } catch (error) {
            console.error(error);
        }
        barcodeInput.value = "";
    }
});

window.checkout = async () => {
    if(Object.keys(cart).length === 0) return;

    let rawTotalNum = 0;
    for(let id in cart) {
        rawTotalNum += (cart[id].price * cart[id].qty);
    }
    
    const today = new Date();
    const dateStr = today.getFullYear() + '-' + 
                    String(today.getMonth() + 1).padStart(2, '0') + '-' + 
                    String(today.getDate()).padStart(2, '0');

    // 1. Lưu đơn hàng
    await update(ref(db, `orders/${currentOrderId}`), {
        status: "da_nhan_tien",
        paidAt: new Date().toLocaleString(),
        date: dateStr,
        note: noteEl.value,
        total: totalPriceEl.innerText,
        rawTotal: rawTotalNum
    });

    // 2. Trừ tồn kho
    for (let id in cart) {
        const itemQty = cart[id].qty;
        const productRef = ref(db, `products/${id}`);
        const pSnap = await get(productRef);
        if (pSnap.exists()) {
            let currentStock = pSnap.val().stock || 0;
            let newStock = Math.max(0, currentStock - itemQty);
            await update(productRef, { stock: newStock });
        }
    }

    printBill();

    currentOrderId++;
    await set(ref(db, "currentOrderId"), currentOrderId);
    cart = {}; renderCart(); noteEl.value = ""; 
    orderIdEl.innerText = currentOrderId;
    barcodeInput.focus();
};

function printBill() {
    const printWindow = window.open('', '_blank', 'width=400,height=600');
    let billHTML = `
    <html>
    <body style="font-family:monospace; width:300px;">
        <h2 style="text-align:center">MINI STORE</h2>
        <hr>
        <p>Hóa đơn: #${currentOrderId}</p>
        <p>Ngày: ${new Date().toLocaleString()}</p>
        <hr>
    `;

    for (let id in cart) {
        let item = cart[id];
        billHTML += `<p>${item.name} x${item.qty}: ${(item.price * item.qty).toLocaleString()}đ</p>`;
    }

    billHTML += `
        <hr>
        <h3>TỔNG: ${totalPriceEl.innerText}đ</h3>
        <p style="text-align:center">Cảm ơn quý khách!</p>
    </body>
    </html>`;

    printWindow.document.write(billHTML);
    printWindow.document.close();
    setTimeout(() => { printWindow.print(); }, 250);
}

init();