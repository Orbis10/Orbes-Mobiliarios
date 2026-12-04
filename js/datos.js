const DATOS={
 empresa:{nombre:"Orbes Mobiliarios",eslogan:"Medida Exacta Acabado Perfecto",direccion:"Calle 33C #26-11, Cali, Colombia",mapa:"Calle 33C #26-11, Cali, Colombia"},
 whatsapp:{numero:"573167529154",boton:"Agenda tu visita"},
 redes:{facebook:"https://facebook.com/orbesmobiliarios",instagram:"https://instagram.com/orbesmobiliarios"},
 portada:[1,2,3,4,5].map(n=>({foto:"imagenes/portada/portada-"+n+".webp"})),
 lineas:[
 {id:"cocinas",nombre:"Cocinas",recorte:"imagenes/productos-recorte/cocinas.png",desc:"Cocinas a medida donde cada centímetro trabaja para ti."},
 {id:"closets",nombre:"Closets",recorte:"imagenes/productos-recorte/closets.png",desc:"Closets que organizan tu vida con orden y estilo."},
 {id:"muebles",nombre:"Muebles",recorte:"imagenes/productos-recorte/muebles.png",desc:"Muebles con carácter, hechos para tu espacio."},
 {id:"puertas",nombre:"Puertas",recorte:"imagenes/productos-recorte/puertas.png",desc:"Puertas resistentes y bien terminadas para cada ambiente."}],
 disenos:[
 ...["Cocina en L","Cocina con isla","Cocina grande","Cocina pequeña","Con mueble superior","Con mueble inferior"].map(n=>d("cocinas",n)),
 ...["Vestier","Closet estándar","Zapatero","Closet esquinero"].map(n=>d("closets",n)),
 ...["Multimueble de baño","Mueble de televisor","Cajonera","Mesa de noche"].map(n=>d("muebles",n)),
 ...["Puerta de baño","Puerta de habitación"].map(n=>d("puertas",n))],
 listos:[l("muebles","Cajonera de 4 puestos",1250000),l("muebles","Mueble de televisor 1.6 m",980000),l("closets","Zapatero de 12 pares",640000),l("puertas","Puerta de habitación 80 cm",890000),l("muebles","Multimueble de baño",720000)],
 menu:[{t:"Iniciar sesión",h:"#/pagina/iniciar-sesion"},{t:"Quiénes somos",h:"#/pagina/quienes-somos"},{t:"Administrador",h:"administrador.html"}],
 paginas:{"quienes-somos":{t:"Quiénes somos",txt:"Somos Orbes Mobiliarios, carpintería caleña especializada en cocinas, closets, muebles y puertas a medida."},"iniciar-sesion":{t:"Iniciar sesión",txt:"El acceso administrativo está disponible desde el enlace Administrador del menú."}}
};
function quitar(s){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-")}
function cols(c,s){return ["Roble claro","Nogal","Blanco"].map(n=>({n,f:`imagenes/${c}/${s}-${quitar(n)}.webp`}))}
function d(c,n){const s=quitar(n);return{id:c+"-"+s,linea:c,nombre:n,colores:cols(c,s),fotos:[1,2,3].map(i=>`imagenes/${c}/${s}-${i}.webp`)}}
function l(c,n,precio){const s=quitar(n);return{id:"listo-"+s,linea:c,nombre:n,precio,colores:cols("listos",s),fotos:[1,2].map(i=>`imagenes/listos/${s}-${i}.webp`)}}
