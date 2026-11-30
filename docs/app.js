/* ===============================
VARIABLES GLOBALES Y CONEXIÓN
=============================== */
let productos = [];
let productosFamilias = []; 
let listaPrecioActiva = "LP4"; // Se actualizará desde Supabase
let carrito = JSON.parse(localStorage.getItem("carrito")) || [];
let cliente = null; 
let logoBase64 = null;

const URL_BASE_IMAGENES = "https://cesaralarconmaesra.github.io/catalogo-maesra/"; 
const cacheImagenes = {};

/* ===============================
INICIO Y LOGIN
=============================== */
document.addEventListener("DOMContentLoaded", async () => {
  
  // 1. Verificar si hay sesión activa
  const { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    // Login temporal con prompt
    const email = prompt("Ingresa tu correo:");
    const password = prompt("Ingresa tu contraseña:");
    
    if (email && password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        alert("Error al iniciar sesión: " + error.message);
        return;
      }
    } else {
      return; // Si cancela, no carga nada
    }
  }

  // 2. Obtener el perfil (Nombre y Lista asignada)
  const { data: { user } } = await supabase.auth.getUser();
  const { data: perfil } = await supabase
    .from('perfiles')
    .select('nombre_cliente, lista_precio')
    .eq('id', user.id)
    .single();

  if (perfil) {
      cliente = perfil.nombre_cliente;
      listaPrecioActiva = perfil.lista_precio; 
  }

  // 3. Iniciar la App
  conectarBotones();
  actualizarIndicadorLista();
  actualizarContadorCarrito();
  calcularTotalCarrito();
  await cargarProductos(); // Llama a la función de Supabase

  // Ocultar promociones y top
  document.querySelectorAll('section').forEach(sec => {
      if (sec.innerText.includes("Promociones") || sec.innerText.includes("Más vendidos")) {
          sec.style.display = "none";
      }
  });

  // 4. Eventos de la UI
  const buscador = document.getElementById("buscador");
  if (buscador) {
    buscador.addEventListener("input", e => {
        // 1. Pasamos a minúsculas y quitamos espacios extra
        const texto = e.target.value.trim().toLowerCase();
        
        // 2. Si el buscador está vacío, mostramos todo el catálogo
        if (texto === "") {
            mostrarProductos(productos);
            return;
        }

        // 3. Separamos la búsqueda en palabras (ej. "bisagra laton" -> ["bisagra", "laton"])
        const palabras = texto.split(/\s+/);

        // 4. Filtramos los productos
        const filtrados = productos.filter(p => {
            // Juntamos toda la info del producto en un solo texto largo
            const infoProducto = [
                p.codigo,
                p.producto,
                p.marca,
                p.familia,
                p.unidad,
                p.master,
                p.inner
            ].join(" ").toLowerCase();

            // Verificamos que TODAS las palabras buscadas estén en la info del producto
            return palabras.every(palabra => infoProducto.includes(palabra));
        });

        mostrarProductos(filtrados);
    });
  }

  // Modal Password (Oculto/Inactivo ya que usamos Supabase Auth)
  const formPassword = document.getElementById("formPassword");
  if (formPassword) {
    formPassword.addEventListener("submit", function (e) {
      e.preventDefault(); // Solo prevenimos el envío para que no recargue
    });
  }
});

/* ===============================
CARGAR PRODUCTOS DESDE SUPABASE
=============================== */
async function cargarProductos() {
  try {
    console.log("Cargando catálogo desde Supabase...");
    
    // Llamamos a la función mágica de la base de datos
    const { data, error } = await supabase.rpc('obtener_catalogo_cliente');

    if (error) throw error;

    // Mapeamos los datos al formato de tu app
    productos = data.map(p => {
      // Generamos la lista de posibles rutas para la imagen
      let rutaImagen = "img/sin_imagen.jpg";
      if (p.codigo) {
          // El navegador intentará estos formatos en orden
          rutaImagen = `img/${p.codigo}.png|img/${p.codigo}.jpg|img/${p.codigo}.jpeg|img/${p.codigo}.gif|img/${p.codigo}.svg`;
      }

      return {
        clave: p.clave,
        codigo: p.codigo,
        producto: p.producto,
        familia: p.familia,
        marca: p.marca,
        unidad: p.unidad,
        master: p.master,
        inner: p.inner,
        restricciones: p.restricciones,
        top: p.top,
        precioPromocion: Number(p.precioPromocion || 0),
        precioLP1: Number(p.precioLP1 || 0),
        precioLP4: Number(p.precioLP4 || 0),
        imagen: rutaImagen // <-- Aquí guardamos la "cadena" de rutas
      };
    });

    // Ordenar por promociones
    productos.sort((a,b)=>{
        const ap = Number(a.precioPromocion)>0;
        const bp = Number(b.precioPromocion)>0;
        return bp-ap;
    });

    mostrarPromociones(productos);
    mostrarTopProductos(productos);
    mostrarProductos(productos);
     // Nueva función para mostrar las familias
    mostrarFamilias(productos);

    await cargarLogo();

    activarCarruselAutomatico("promoTrack");
    activarCarruselAutomatico("topProductos");

  } catch (error) {
    console.error("Error cargando productos:", error);
    alert("Hubo un error al cargar el catálogo. Revisa la consola.");
  }
}

/* ===============================
BOTONES
=============================== */
function conectarBotones() {
  const btnCarrito = document.getElementById("btnCarrito");
  const btnSalir = document.getElementById("btnSalir"); // <-- NUEVO

  if (btnCarrito) btnCarrito.onclick = abrirCarrito;
  
  // Configurar el botón de salir
  if (btnSalir) {
      btnSalir.style.display = 'inline-block'; // Lo mostramos
      btnSalir.onclick = async () => {
          await supabase.auth.signOut(); // Cerramos sesión en Supabase
          localStorage.removeItem("carrito"); // Limpiamos el carrito
          window.location.reload(); // Recargamos la página para que pida login de nuevo
      };
  }
}

/* ===============================
INDICADOR LISTA
=============================== */
function actualizarIndicadorLista() {
  const info = document.getElementById("infoLista");
  if (info) {
    info.textContent = "📊 " + listaPrecioActiva;
  }
}

/* ===============================
PROMOCIONES
=============================== */
function mostrarPromociones(lista) {
  const contenedor = document.getElementById("promoTrack");
  if (!contenedor) return;

  contenedor.innerHTML = "";

  const promos = lista.filter(p =>
    Number(p.precioPromocion) > 0 &&
    Number(p.precioPromocion) < Number(p.precioLP4)
  );

  promos.forEach(p => {
    const card = document.createElement("div");
    card.className = "card card-promo";

    card.innerHTML = `
      <div class="badge-promo">🔥 PROMOCIÓN</div>
      <img src="${obtenerImagenFallback(p.imagen)}" onerror="siguienteImagen(this, '${p.imagen}')">
      <h4>${p.producto}</h4>
      <p>${p.codigo}</p>
      <div class="precio-anterior">$${Number(p.precioLP4).toFixed(2)}</div>
      <div class="precio-promo">$${Number(p.precioPromocion).toFixed(2)}</div>
    `;

    card.onclick = () => abrirDetalle(p);
    contenedor.appendChild(card);
  });
}

/* ===============================
TOP PRODUCTOS
=============================== */
function mostrarTopProductos(lista) {
  const contenedor = document.getElementById("topProductos");
  if (!contenedor) return;

  contenedor.innerHTML = "";

  const top = lista.filter(p => p.top === true);

  top.forEach(p => {
    const card = document.createElement("div");
    card.className = "card-top";

    card.innerHTML = `
      <img src="${obtenerImagenFallback(p.imagen)}" onerror="siguienteImagen(this, '${p.imagen}')">
      <h4>${p.producto}</h4>
      <p>${p.codigo}</p>
    `;

    card.onclick = () => abrirDetalle(p);
    contenedor.appendChild(card);
  });
}

/* ===============================
CARRUSEL OPTIMIZADO
=============================== */
function activarCarruselAutomatico(id) {
  const contenedor = document.getElementById(id);
  if (!contenedor) return;

  let animando = false;

  function moverBloque() {
    if (animando) return;
    animando = true;

    const cards = contenedor.querySelectorAll(".card, .card-top");

    if (cards.length === 0) {
      animando = false;
      return;
    }

    const anchoCard = cards[0].offsetWidth;
    const anchoVisible = contenedor.clientWidth;
    const tarjetasVisibles = Math.floor(anchoVisible / anchoCard);
    const desplazamiento = tarjetasVisibles * anchoCard;

    contenedor.scrollBy({
      left: desplazamiento,
      behavior: "smooth"
    });

    setTimeout(() => {
      if (contenedor.scrollLeft + anchoVisible >= contenedor.scrollWidth) {
        contenedor.scrollTo({ left: 0, behavior: "smooth" });
      }
      animando = false;
    }, 1200);
  }

  setInterval(moverBloque, 4000);
}

/* ===============================
FAMILIAS
=============================== */
function mostrarFamilias(productos) {
  const contenedor = document.getElementById("familiasTrack");
  if (!contenedor) return;

  contenedor.innerHTML = "";

  // Extraemos las familias únicas
  const familiasUnicas = [];
  const nombresVistos = new Set();

  productos.forEach(p => {
      if (p.familia && !nombresVistos.has(p.familia)) {
          nombresVistos.add(p.familia);
          familiasUnicas.push(p.familia);
      }
  });

  // Creamos el contenedor de los "chips"
  const chipsContainer = document.createElement("div");
  chipsContainer.style.display = "flex";
  chipsContainer.style.overflowX = "auto";
  chipsContainer.style.gap = "10px";
  chipsContainer.style.padding = "10px 0";
  chipsContainer.style.scrollbarWidth = "thin"; // Para que la barra no sea estorbosa

  // Botón para limpiar el filtro (Mostrar todos)
  const btnTodos = document.createElement("button");
  btnTodos.textContent = "Todos";
  btnTodos.style.padding = "8px 16px";
  btnTodos.style.backgroundColor = "#1f2d3d"; // Color de tu header
  btnTodos.style.color = "white";
  btnTodos.style.border = "none";
  btnTodos.style.borderRadius = "20px";
  btnTodos.style.cursor = "pointer";
  btnTodos.style.whiteSpace = "nowrap";
  
  btnTodos.onclick = () => {
      document.getElementById("buscador").value = "";
      document.getElementById("buscador").dispatchEvent(new Event('input'));
  };
  chipsContainer.appendChild(btnTodos);

  // Dibujamos cada familia como un botón
  familiasUnicas.forEach(fam => {
    const chip = document.createElement("button");
    chip.textContent = fam;
    chip.style.padding = "8px 16px";
    chip.style.backgroundColor = "#f0f0f0"; // Color gris claro
    chip.style.color = "#333";
    chip.style.border = "1px solid #ccc";
    chip.style.borderRadius = "20px";
    chip.style.cursor = "pointer";
    chip.style.whiteSpace = "nowrap";
    chip.style.fontSize = "14px";

    // Efecto al pasar el mouse (opcional)
    chip.onmouseover = () => chip.style.backgroundColor = "#e0e0e0";
    chip.onmouseout = () => chip.style.backgroundColor = "#f0f0f0";

    // Al hacer clic, buscamos esa familia
    chip.onclick = () => {
        document.getElementById("buscador").value = fam;
        document.getElementById("buscador").dispatchEvent(new Event('input'));
        window.scrollTo({ top: 0, behavior: 'smooth' }); // Subir al inicio al filtrar
    };

    chipsContainer.appendChild(chip);
  });

  contenedor.appendChild(chipsContainer);
}

/* ===============================
PRODUCTOS
=============================== */
function mostrarProductos(lista) {
  const contenedor = document.getElementById("listaProductos");
  if (!contenedor) return;

  contenedor.innerHTML = "";

  lista.forEach(p => {
    const enPromo =
      Number(p.precioPromocion) > 0 &&
      Number(p.precioPromocion) < Number(p.precioLP4);

    let precio =
      listaPrecioActiva === "LP1"
        ? Number(p.precioLP1)
        : enPromo
          ? Number(p.precioPromocion)
          : Number(p.precioLP4);

    const card = document.createElement("div");
    card.className = "card";

    card.innerHTML = `
      ${enPromo ? `<div class="badge-promo">🔥 PROMOCIÓN</div>` : ""}
      <img src="${obtenerImagenFallback(p.imagen)}" onerror="siguienteImagen(this, '${p.imagen}')">
      <h4>${p.producto}</h4>
      <p>${p.codigo}</p>
      <div class="precio-normal">$${precio.toFixed(2)}</div>
    `;

    card.onclick = () => abrirDetalle(p);
    contenedor.appendChild(card);
  });
}

/* ===============================
DETECTOR DE EXTENSIONES DE IMAGEN
=============================== */
function obtenerImagenFallback(imagenString) {
    if (!imagenString.includes('|')) return imagenString;
    const rutas = imagenString.split('|');
    return rutas[0]; 
}

function siguienteImagen(imgElement, imagenString) {
    if (!imagenString.includes('|')) {
        imgElement.src = 'img/sin_imagen.jpg';
        return;
    }
    const rutas = imagenString.split('|');
    rutas.shift();
    
    if (rutas.length > 0) {
        imgElement.src = rutas[0];
        imgElement.onerror = () => siguienteImagen(imgElement, rutas.join('|'));
    } else {
        imgElement.src = 'img/sin_imagen.jpg';
        imgElement.onerror = null;
    }
}

/* ===============================
CARRITO
=============================== */

function abrirCarrito() {
  document.getElementById("modalCarrito").classList.remove("oculto");
  renderizarCarrito();
}

function cerrarCarrito() {
  document.getElementById("modalCarrito").classList.add("oculto");
}

function guardarCarrito() {
  localStorage.setItem("carrito", JSON.stringify(carrito));
  renderizarCarrito();
  actualizarContadorCarrito();
  calcularTotalCarrito();
}

/* ===============================
VACIAR CARRITO
=============================== */

function vaciarCarrito() {

  if (carrito.length === 0) return;

  if (confirm("¿Deseas vaciar el carrito?")) {
    carrito.length = 0;
    guardarCarrito();
  }

}

function actualizarContadorCarrito() {
  const contador = document.getElementById("contadorCarrito");
  if (!contador) return;
  const total = carrito.reduce((a, b) => a + b.cantidad, 0);
  contador.textContent = total;
  contador.style.display = total > 0 ? "inline-block" : "none";
}

function calcularTotalCarrito() {
  const total = carrito.reduce((a, b) => a + (b.precio * b.cantidad), 0);

  const totalCarrito = document.getElementById("totalCarrito");
  const totalHeader = document.getElementById("totalHeader");

  if (totalCarrito) totalCarrito.textContent = total.toFixed(2);
  if (totalHeader) totalHeader.textContent = total.toFixed(2);
}

/* ===============================
TOGGLE LISTA
=============================== */

function toggleListaPrecio() {

  if (listaPrecioActiva === "LP4") {
    document.getElementById("modalPassword").classList.remove("oculto");
  } else {
    listaPrecioActiva = "LP4";
    localStorage.setItem("listaPrecio", "LP4");
    actualizarIndicadorLista();
    mostrarProductos(productos);
  }
}
function abrirDetalle(p){

  document.getElementById("modal").classList.remove("oculto");

  document.getElementById("dImagen").src = p.imagen;
  document.getElementById("dNombre").textContent = p.producto;
  document.getElementById("dCodigo").textContent = "Código: " + p.codigo;
  document.getElementById("dMarca").textContent = "Marca: " + (p.marca || "");
  document.getElementById("dUnidad").textContent = "Unidad: " + (p.unidad || "");
  document.getElementById("dMaster").textContent = "Master: " + (p.master || "");
  document.getElementById("dInner").textContent = "Inner: " + (p.inner || "");

  const enPromo =
    Number(p.precioPromocion) > 0 &&
    Number(p.precioPromocion) < Number(p.precioLP4);

  let precio =
    listaPrecioActiva === "LP1"
      ? Number(p.precioLP1)
      : enPromo
        ? Number(p.precioPromocion)
        : Number(p.precioLP4);

  document.getElementById("dPrecio").textContent =
    "Precio: $" + precio.toFixed(2);

  const btnAgregar = document.getElementById("btnAgregarCarrito");
  btnAgregar.onclick = () => agregarAlCarrito(p, precio);
}

function cerrarModal(){
  document.getElementById("modal").classList.add("oculto");
}

document.getElementById("cerrar").onclick = cerrarModal;

/* ===============================
AGREGAR AL CARRITO
=============================== */

function agregarAlCarrito(p, precio){

  const existe = carrito.find(item => item.codigo === p.codigo);

  if(existe){
    existe.cantidad++;
  } else {
    carrito.push({
      producto: p.producto,
      codigo: p.codigo,
      precio: precio,
      cantidad: 1
    });
  }

  guardarCarrito();
  cerrarModal();
}

/* ===============================
RENDER CARRITO
=============================== */

function renderizarCarrito(){

  const contenedor = document.getElementById("contenidoCarrito");
  if (!contenedor) return;

  contenedor.innerHTML = "";

  if (carrito.length === 0) {
    contenedor.innerHTML = "<p>El carrito está vacío</p>";
    return;
  }

  carrito.forEach((p, index) => {

    const subtotal = p.precio * p.cantidad;

    const div = document.createElement("div");
    div.className = "item-carrito";

    div.innerHTML = `
      <strong>${p.producto}</strong><br>
      Código: ${p.codigo}<br>
      Precio unitario: $${p.precio.toFixed(2)}<br><br>

      <button class="menos">➖</button>
      <input type="number" value="${p.cantidad}" min="1">
      <button class="mas">➕</button>

      <br><br>
      Subtotal: $${subtotal.toFixed(2)}<br><br>

      <button class="eliminar">🗑 Eliminar</button>
      <hr>
    `;

    div.querySelector(".menos").onclick = () => cambiarCantidad(index, -1);
    div.querySelector(".mas").onclick = () => cambiarCantidad(index, 1);
    div.querySelector(".eliminar").onclick = () => eliminarProducto(index);

    div.querySelector("input").onchange = (e)=>{
      actualizarCantidad(index, e.target.value);
    };

    contenedor.appendChild(div);

  });
}

function cambiarCantidad(index,cambio){
  carrito[index].cantidad += cambio;
  if(carrito[index].cantidad <= 0){
    carrito.splice(index,1);
  }
  guardarCarrito();
}

function actualizarCantidad(index,cantidad){
  cantidad = parseInt(cantidad);
  if(isNaN(cantidad) || cantidad <= 0){
    carrito.splice(index,1);
  }else{
    carrito[index].cantidad = cantidad;
  }
  guardarCarrito();
}

function eliminarProducto(index){
  carrito.splice(index,1);
  guardarCarrito();
}

/* ===============================
WHATSAPP
=============================== */

function enviarWhatsApp(){
  if(carrito.length === 0){
    alert("Carrito vacío");
    return;
  }

  let total = 0;
  // Usamos el nombre del cliente que iniciaste sesión
  let msg = `🛒 Pedido MAESRA - Cliente: ${cliente || 'Desconocido'}%0A%0A`;

  carrito.forEach(p=>{
    const sub = p.precio * p.cantidad;
    total += sub;

    msg += `📦 ${p.producto}%0A`;
    msg += `Código: ${p.codigo}%0A`;
    msg += `Cantidad: ${p.cantidad}%0A`;
    msg += `Precio unitario: $${p.precio.toFixed(2)}%0A`;
    msg += `Subtotal: $${sub.toFixed(2)}%0A%0A`;
  });

  msg += `💰 TOTAL: $${total.toFixed(2)}`;

  window.open(`https://wa.me/5216561500410?text=${msg}`);
}

// ===============================
// CARGAR LOGO
// ===============================

async function cargarLogo() {

    try {

        const res = await fetch("img/MAESRA.jpg");
        const blob = await res.blob();

        return new Promise(resolve => {

            const reader = new FileReader();

            reader.onloadend = () => {

                logoBase64 = reader.result;
                resolve();

            };

            reader.readAsDataURL(blob);

        });

    } catch(e){

        console.warn("No se pudo cargar logo");

    }

}


// ===============================
// OPTIMIZADOR DE IMÁGENES
// ===============================

async function cargarImagenOptimizada(rutaImagen, tamañoMax = 200){

    if(!rutaImagen) return null;

    if(cacheImagenes[rutaImagen]){
        return cacheImagenes[rutaImagen];
    }

    try{

        const url = rutaImagen.startsWith("http")
            ? rutaImagen
            : URL_BASE_IMAGENES + rutaImagen;

        const response = await fetch(url);

        if(!response.ok){
            console.warn("Imagen no encontrada:", url);
            return null;
        }

        const blob = await response.blob();

        return new Promise(resolve => {

            const img = new Image();

            img.onload = function(){

                const canvas = document.createElement("canvas");
                const ctx = canvas.getContext("2d");

                let w = img.width;
                let h = img.height;

                if(w > h){

                    if(w > tamañoMax){
                        h *= tamañoMax / w;
                        w = tamañoMax;
                    }

                }else{

                    if(h > tamañoMax){
                        w *= tamañoMax / h;
                        h = tamañoMax;
                    }

                }

                canvas.width = w;
                canvas.height = h;

                ctx.drawImage(img,0,0,w,h);

                const base64 = canvas.toDataURL("image/jpeg",0.75);

                cacheImagenes[rutaImagen] = base64;

                resolve(base64);

            };

            img.onerror = () => resolve(null);

            img.src = URL.createObjectURL(blob);

        });

    }catch(e){

        console.warn("Error cargando imagen", rutaImagen);
        return null;

    }

}


// ===============================
// PRECARGA MASIVA DE IMÁGENES
// ===============================

async function precargarImagenes(productos, lote = 20){

const imagenes = [
    ...new Set(
        productos.map(p => p.imagen).filter(Boolean)
    )
];

    let index = 0;

    async function worker(){

        while(index < imagenes.length){

            const actual = imagenes[index++];

            if(!cacheImagenes[actual]){
                await cargarImagenOptimizada(actual,200);
            }

        }

    }

    const workers = [];

    for(let i=0;i<lote;i++){
        workers.push(worker());
    }

    await Promise.all(workers);

}

async function generarCatalogoCompletoPDF(){

    await PDFGenerador.generar();

}
// ======================================
// BARRA DE PROGRESO PDF
// ======================================

function mostrarProgreso() {

    const cont = document.getElementById("progresoContainer");

    if (cont) {
        cont.style.display = "block";
    }

    actualizarProgreso(0, 100);
}

function actualizarProgreso(actual, total) {

    const barra = document.getElementById("barraProgreso");
    const texto = document.getElementById("progresoTexto");

    if (!barra || !texto) return;

    const porcentaje = Math.round((actual / total) * 100);

    barra.style.width = porcentaje + "%";
    texto.innerText = porcentaje + "%";
}

function ocultarProgreso() {

    const cont = document.getElementById("progresoContainer");

    if (cont) {
        cont.style.display = "none";
    }

}