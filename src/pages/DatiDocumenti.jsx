import {useOutletContext} from "react-router-dom";
import MedicalCertificateCard from "../components/MedicalCertificateCard.jsx";
function formatDate(value) {
  if (!value) return "Non indicata";
  const raw = String(value).slice(0, 10);
  const date = new Date(`${raw}T12:00:00`);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric" });
}

function DataItem({ label, value, wide = false }) {
  return (
    <div className={`student-profile-data-item${wide ? " is-wide" : ""}`}>
      <span>{label}</span>
      <strong>{value || "Non indicato"}</strong>
    </div>
  );
}


export default function DatiDocumenti(){
 const {student,sessionUser}=useOutletContext()||{};
 if(!student?.id)return <section className="page-section orchidea-page"><div className="content-card warning-card"><h2>Dati e documenti non disponibili</h2><p>Questo account non è collegato a un tesseramento.</p></div></section>;
 const fiscalCode=student.cf||student.codice_fiscale||"";
 return <section className="page-section orchidea-page student-profile-page-v1 os-documents-page">
 <div className="os-documents-heading"><span className="eyebrow">AREA RISERVATA</span><h1>Dati e documenti</h1><p>La tua anagrafica, la tessera e il certificato medico.</p></div>
 <MedicalCertificateCard studentId={student.id}/>
      <div className="student-profile-info-card">
        <div className="student-profile-info-head">
          <div><span className="eyebrow">Dati personali</span><h2>La tua anagrafica Orchidea</h2></div>
          <span className={student.tessera_attiva !== false ? "status-pill ok" : "status-pill warn"}>{student.tessera_attiva !== false ? "Tessera attiva" : "Da verificare"}</span>
        </div>

        <div className="student-profile-data-grid">
          <DataItem label="Nome" value={student.nome} />
          <DataItem label="Cognome" value={student.cognome} />
          <DataItem label="Email" value={student.email || sessionUser?.email} wide />
          <DataItem label="Telefono" value={student.telefono} />
          <DataItem label="Codice fiscale" value={fiscalCode} />
          <DataItem label="Data di nascita" value={formatDate(student.nascita || student.data_nascita)} />
          <DataItem label="Luogo di nascita" value={student.luogo || student.luogo_nascita} />
          <DataItem label="Residenza" value={student.residenza} wide />
        </div>
      </div>

      <div className="student-profile-membership-card">
        <div><span>Numero tessera</span><strong>{student.numero_tessera || "Da assegnare"}</strong></div>
        <div><span>Stagione</span><strong>{student.stagione || "2026/2027"}</strong></div>
        <div><span>Profilo</span><strong>{student.is_corsista ? "Corsista Orchidea" : "Associato Orchidea"}</strong></div>
      </div>

      <div className="student-profile-help-card">
        <strong>Vedi un dato non corretto?</strong>
        <p>Per proteggere la tua anagrafica, nome, contatti e codice fiscale non sono modificabili direttamente dall’app. Puoi chiedere la correzione alla segreteria Orchidea.</p>
      </div>

 </section>
}
