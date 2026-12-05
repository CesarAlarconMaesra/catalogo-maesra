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
    // Mostramos el modal de login
    document.getElementById("modalLogin").classList.remove("oculto");

    // Escuchamos cuando el usuario envíe el formulario
    document.getElementById("formLogin").addEventListener("submit", async (e) => {
      e.preventDefault();
      
      const email = document.getElementById("loginEmail").value.trim();
      const password = document.getElementById("loginPassword").value.trim();
      const btn = document.getElementById("btnIngresar");
      const errorP = document.getElementById("loginError");

      btn.textContent = "Cargando...";
      btn.disabled = true;
      errorP.style.display = "none";

      const { error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        errorP.textContent = "❌ Correo o contraseña incorrectos.";
        errorP.style.display = "block";
        btn.textContent = "Ingresar";
        btn.disabled = false;
      } else {
        // Si es exitoso, recargamos la página para que cargue todo
        window.location.reload();
      }
    });

    return; // Detenemos la ejecución aquí hasta que se loguee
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

  // Botón para cerrar el modal de compras
  const btnCerrarCompras = document.getElementById("cerrarCompras");
  if (btnCerrarCompras) {
      btnCerrarCompras.onclick = () => {
          document.getElementById("modalCompras").classList.add("oculto");
      };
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
      return {
        clave: p.clave,
        codigo: p.codigo || "",
        producto: p.producto || p.nombre || "Sin nombre",
        familia: p.familia || "",
        marca: p.marca || "",
        unidad: p.unidad || p.um || "",
        master: p.master || p.piezas_por_caja || "",
        inner: p.inner || p.codigo_interno || "",
        restricciones: p.restricciones || "",
        top: p.top || false,
        precioPromocion: Number(p.precioPromocion || 0),
        precioLP1: Number(p.precioLP1 || 0),
        precioLP4: Number(p.precioLP4 || 0),
        // ESTA ES LA LÍNEA CORRECTA PARA LAS IMÁGENES
        imagen: (p.imagen && p.imagen !== "NULL") ? p.imagen : "img/sin_imagen.jpg"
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
  const btnSalir = document.getElementById("btnSalir");
  const btnPerfil = document.getElementById("btnPerfil");
  const btnToggleFamilias = document.getElementById("btnToggleFamilias");
  const btnMisCompras = document.getElementById("btnMisCompras");
  
  // NUEVO: Pintar el nombre del cliente
  const spanCliente = document.getElementById("nombreClienteUI");
  const textoCliente = document.getElementById("textoNombreCliente");
  
  if (spanCliente && textoCliente && cliente) {
      // Si el nombre es muy largo, lo cortamos a 20 caracteres para que no rompa el diseño
      const nombreCorto = cliente.length > 33 ? cliente.substring(0, 33) + "..." : cliente;
      
      // Pintamos solo el texto
      textoCliente.textContent = nombreCorto;
      
      // Mostramos el contenedor con flexbox para que el ícono y el texto se alineen
      spanCliente.style.display = "flex"; 
      spanCliente.title = cliente; // Al pasar el mouse, muestra el nombre completo
  }

  if (btnCarrito) btnCarrito.onclick = abrirCarrito;
  
  // Configurar el botón de salir
  if (btnSalir) {
      btnSalir.style.display = 'inline-block'; // Aseguramos que se muestre
      btnSalir.onclick = async () => {
          await supabase.auth.signOut(); 
          localStorage.removeItem("carrito"); 
          window.location.reload(); 
      };
  }

  // Configurar el botón de Mi Perfil
  if (btnPerfil) {
      btnPerfil.style.display = 'inline-block';
      btnPerfil.onclick = async () => {
          const nuevaPassword = prompt("Ingresa tu nueva contraseña (mínimo 6 caracteres):");
          
          if (nuevaPassword && nuevaPassword.length >= 6) {
              const { error } = await supabase.auth.updateUser({ password: nuevaPassword });
              if (error) {
                  alert("Error al cambiar la contraseña: " + error.message);
              } else {
                  alert("✅ ¡Contraseña actualizada con éxito!");
              }
          } else if (nuevaPassword !== null) {
              alert("La contraseña debe tener al menos 6 caracteres.");
          }
      };
  }

  // Configurar el botón de Mis Compras (NUEVO)
  if (btnMisCompras) {
      btnMisCompras.style.display = 'inline-block';
      btnMisCompras.onclick = abrirMisCompras;
  }

  // Lógica para ocultar/mostrar familias
  if (btnToggleFamilias) {
      const track = document.getElementById("familiasTrack");
      btnToggleFamilias.onclick = () => {
          if (track.style.display === "none") {
              track.style.display = "block"; // Lo muestra
              btnToggleFamilias.textContent = "📌"; // Pin normal
          } else {
              track.style.display = "none"; // Lo oculta
              btnToggleFamilias.textContent = "📍"; // Pin "caído" (opcional, cambia el emoji)
          }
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

  const familiasUnicas = [];
  const nombresVistos = new Set();

  productos.forEach(p => {
      if (p.familia && !nombresVistos.has(p.familia)) {
          nombresVistos.add(p.familia);
          familiasUnicas.push(p.familia);
      }
  });
  familiasUnicas.sort();

  const chipsContainer = document.createElement("div");
  chipsContainer.style.display = "flex";
  chipsContainer.style.flexWrap = "wrap"; 
  chipsContainer.style.gap = "8px";
  chipsContainer.style.maxHeight = "300px"; 
  chipsContainer.style.overflowY = "auto"; 
  chipsContainer.style.paddingRight = "3px"; 
  chipsContainer.style.scrollbarWidth = "thin"; 
  chipsContainer.style.scrollbarColor = "#ccc transparent";

  // Variable para guardar cuál es el chip activo
  let chipActivo = null;

  // Función auxiliar para resetear los colores
  const resetearColores = () => {
      const todosLosBotones = chipsContainer.querySelectorAll("button");
      todosLosBotones.forEach(btn => {
          btn.style.backgroundColor = btn.textContent === "Todos" ? "#1f2d3d" : "#ffffff";
          btn.style.color = btn.textContent === "Todos" ? "white" : "#333";
      });
  };

  // Botón "Todos"
  const btnTodos = document.createElement("button");
  btnTodos.textContent = "Todos";
  btnTodos.style.padding = "5px 11px";
  btnTodos.style.backgroundColor = "#1f2d3d"; // Color activo por defecto
  btnTodos.style.color = "white";
  btnTodos.style.border = "none";
  btnTodos.style.borderRadius = "15px";
  btnTodos.style.cursor = "pointer";
  btnTodos.style.fontSize = "11px"; 
  
  btnTodos.onclick = () => {
      document.getElementById("buscador").value = "";
      document.getElementById("buscador").dispatchEvent(new Event('input'));
      
      // Reseteamos colores y marcamos "Todos" como activo
      resetearColores();
      btnTodos.style.backgroundColor = "#1f2d3d";
      btnTodos.style.color = "white";
      chipActivo = btnTodos;
  };

  // Simulamos un clic inicial en "Todos" para que empiece seleccionado
  setTimeout(() => btnTodos.click(), 100); 
  chipsContainer.appendChild(btnTodos);

  // Dibujamos cada familia
  familiasUnicas.forEach(fam => {
    const chip = document.createElement("button");
    chip.textContent = fam;
    chip.style.padding = "5px 11px";
    chip.style.backgroundColor = "#ffffff"; 
    chip.style.color = "#333";
    chip.style.border = "1px solid #ccc";
    chip.style.borderRadius = "15px";
    chip.style.cursor = "pointer";
    chip.style.fontSize = "11px";
    chip.style.boxShadow = "0 1px 2px rgba(0,0,0,0.1)"; 
    chip.style.transition = "all 0.2s"; // Para que el cambio de color sea suave

    // Efecto hover (solo si no está activo)
    chip.onmouseover = () => { if (chipActivo !== chip) chip.style.backgroundColor = "#f0f0f0"; };
    chip.onmouseout = () => { if (chipActivo !== chip) chip.style.backgroundColor = "#ffffff"; };

    chip.onclick = () => {
        document.getElementById("buscador").value = fam;
        document.getElementById("buscador").dispatchEvent(new Event('input'));
        
        // Reseteamos todos los colores
        resetearColores();
        
        // Pintamos el chip actual como activo (Azul oscuro o el color de tu marca)
        chip.style.backgroundColor = "#1f2d3d"; 
        chip.style.color = "white";
        chip.style.border = "1px solid #1f2d3d";
        chipActivo = chip;
    };

    chipsContainer.appendChild(chip);
  });

  contenedor.appendChild(chipsContainer);
}

/* ===============================
MIS COMPRAS (HISTORIAL)
=============================== */
async function abrirMisCompras() {
    console.log("Abriendo modal de compras...");
    
    const modal = document.getElementById("modalCompras");
    if (modal) {
        modal.classList.remove("oculto");
        modal.style.display = "flex"; 
    } else {
        console.error("No se encontró el elemento #modalCompras en el HTML");
        return;
    }

    const contenedor = document.getElementById("contenidoCompras");
    contenedor.innerHTML = "<p>Consultando historial...</p>";

    const { data: ventasData, error } = await supabase
        .from('ventas')
        .select('factura, fecha, sucursal')
        .order('fecha', { ascending: false });

    if (error) {
        contenedor.innerHTML = "<p>Error al cargar las compras.</p>";
        console.error("Error de Supabase:", error);
        return;
    }

    if (!ventasData || ventasData.length === 0) {
        contenedor.innerHTML = "<p>No tienes compras registradas aún.</p>";
        return;
    }

    // Agrupamos para obtener las últimas 5 facturas únicas
    const facturasUnicas = [];
    const vistas = new Set();
    
    for (let f of ventasData) {
        if (!vistas.has(f.factura)) {
            vistas.add(f.factura);
            facturasUnicas.push(f);
        }
        if (facturasUnicas.length === 5) break;
    }

    let html = "";
    for (let fact of facturasUnicas) {
        const { data: productosData, error: prodError } = await supabase
            .from('ventas')
            .select('*')
            .eq('factura', fact.factura);

        if (prodError) {
            console.error("Error al traer productos de la factura:", fact.factura, prodError);
            continue;
        }

        // AQUÍ ESTÁ EL AJUSTE DE LA ZONA HORARIA
        // Formateo manual cortando el texto de Supabase (evita desfases de zona horaria)
        let fechaFormateada = "Fecha desconocida";
        if (fact.fecha) {
            // Supabase devuelve algo como "2026-12-03T09:14:07+00:00"
            const fechaPartes = fact.fecha.split('T'); // ["2026-12-03", "09:14:07+00:00"]
            if (fechaPartes.length === 2) {
                const soloFecha = fechaPartes[0]; // "2026-12-03"
                const horaCompleta = fechaPartes[1]; // "09:14:07+00:00"
                
                // Extraemos solo la hora y los minutos (los primeros 5 caracteres)
                const horaMinutos = horaCompleta.substring(0, 5); // "09:14"
                
                // Convertimos el formato de fecha de YYYY-MM-DD a DD/MM/YYYY
                const [year, month, day] = soloFecha.split('-');
                fechaFormateada = `${day}/${month}/${year} ${horaMinutos}`;
            }
        }

        html += `<div style="background: #f9f9f9; padding: 15px; margin-bottom: 15px; border-radius: 8px; border-left: 5px solid #1f2d3d; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">`;
        html += `<h4 style="margin: 0 0 5px 0; color: #1f2d3d;">Factura/Remisión: ${fact.factura}</h4>`;
        html += `<p style="margin: 0 0 10px 0; font-size: 13px; color: #666;">📅 ${fechaFormateada} | 🏢 Sucursal: ${fact.sucursal}</p>`;
        
        html += `<table style="width: 100%; border-collapse: collapse; font-size: 13px; background: white;">
            <thead>
                <tr style="background: #eee; text-align: left;">
                    <th style="padding: 8px; border-bottom: 2px solid #ddd;">Código</th>
                    <th style="padding: 8px; border-bottom: 2px solid #ddd;">Producto</th>
                    <th style="padding: 8px; border-bottom: 2px solid #ddd; text-align: right;">Cant.</th>
                </tr>
            </thead>
            <tbody>`;
            
        productosData.forEach(p => {
            html += `<tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 8px;">${p.codigo_producto}</td>
                <td style="padding: 8px;">${p.nombre_producto}</td>
                <td style="padding: 8px; text-align: right; font-weight: bold;">${p.cantidad}</td>
            </tr>`;
        });
        
        html += `</tbody></table></div>`;
    }

    contenedor.innerHTML = html;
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

    // Si la lista es "Lista 1", usa el precio real. Si es otra, usa el precio que viene de la base de datos.
    let precio = listaPrecioActiva === "Lista 1" ? Number(p.precioLP1) : Number(p.precioLP4);
    
    // Si hay promoción, la aplicamos (solo si no es admin/vendedor, opcional)
    if (enPromo && listaPrecioActiva !== "Lista 1") {
        precio = Number(p.precioPromocion);
    }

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

  // Si la lista es "Lista 1", usa el precio real. Si es otra, usa el precio que viene de la base de datos.
    let precio = listaPrecioActiva === "Lista 1" ? Number(p.precioLP1) : Number(p.precioLP4);
    
    // Si hay promoción, la aplicamos (solo si no es admin/vendedor, opcional)
    if (enPromo && listaPrecioActiva !== "Lista 1") {
        precio = Number(p.precioPromocion);
    }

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
      cantidad: 1,
      imagen: p.imagen || "img/sin_imagen.jpg" // <-- AGREGAMOS LA IMAGEN AQUÍ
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
    // Agregamos estilos para que la imagen y el texto se acomoden
    div.style.display = "flex";
    div.style.alignItems = "center";
    div.style.borderBottom = "1px solid #eee";
    div.style.padding = "10px 0";
    div.style.gap = "15px";

    div.innerHTML = `
      <!-- IMAGEN DEL PRODUCTO -->
      <img src="${p.imagen}" onerror="this.src='img/sin_imagen.jpg'" style="width: 60px; height: 60px; object-fit: contain;">
      
      <div style="flex: 1;">
        <strong style="font-size: 16px;">${p.producto}</strong><br>
        <span style="font-size: 13px; color: #666;">Código: ${p.codigo}</span><br>
        <span style="font-size: 14px; color: #1f2d3d; font-weight: bold;">Precio: $${p.precio.toFixed(2)}</span>
      </div>

      <div style="text-align: center;">
        <button class="menos" style="padding: 2px 8px; cursor: pointer; font-size: 16px;">➖</button>
        <input type="number" value="${p.cantidad}" min="1" style="width: 45px; text-align: center; margin: 0 5px; padding: 5px; font-size: 14px;">
        <button class="mas" style="padding: 2px 8px; cursor: pointer; font-size: 16px;">➕</button>
      </div>

      <div style="text-align: right; min-width: 100px;">
        <strong style="font-size: 16px; color: #1f2d3d;">$${subtotal.toFixed(2)}</strong><br>
        <button class="eliminar" style="background: none; border: none; color: #dc3545; cursor: pointer; font-size: 13px; margin-top: 5px;">🗑 Eliminar</button>
      </div>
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
  // Usamos el nombre del cliente si está disponible
  let msg = `🛒 Pedido MAESRA - Cliente: ${cliente || 'Desconocido'}\n\n`;

  carrito.forEach(p=>{
    const sub = p.precio * p.cantidad;
    total += sub;

    msg += `📦 ${p.producto}\n`;
    msg += `Código: ${p.codigo}\n`;
    msg += `Cantidad: ${p.cantidad}\n`;
    msg += `Precio unitario: $${p.precio.toFixed(2)}\n`;
    msg += `Subtotal: $${sub.toFixed(2)}\n\n`;
  });

  msg += `💰 TOTAL: $${total.toFixed(2)}`;

  // La magia está aquí: encodeURIComponent
  window.open(`https://wa.me/5216561500410?text=${encodeURIComponent(msg)}`);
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