import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

interface TestResult {
  test_id: string;
  ocr_status: "success" | "error";
  notification_status: "sent" | "failed";
  consignes_detected: string[];
  latency_ms: number;
  archived: boolean;
  details?: any;
  errors?: string[];
}

export function exportTestReportToPDF(result: TestResult) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let yPosition = 20;

  // En-tête
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text("Rapport de Test Pipeline HDS", pageWidth / 2, yPosition, { align: "center" });
  yPosition += 10;

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100);
  doc.text(`Généré le ${new Date().toLocaleString("fr-FR")}`, pageWidth / 2, yPosition, { align: "center" });
  yPosition += 15;

  // Ligne de séparation
  doc.setDrawColor(200);
  doc.line(15, yPosition, pageWidth - 15, yPosition);
  yPosition += 10;

  // Informations générales
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0);
  doc.text("Informations Générales", 15, yPosition);
  yPosition += 8;

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  
  const generalInfo = [
    ["Document ID", result.test_id],
    ["Statut OCR", result.ocr_status === "success" ? "✓ Succès" : "✗ Erreur"],
    ["Statut Notification", result.notification_status === "sent" ? "✓ Envoyée" : "✗ Échouée"],
    ["Archivage HDS", result.archived ? "✓ Archivé" : "✗ Non archivé"],
    ["Latence totale", `${result.latency_ms}ms`],
    ["Consignes détectées", `${result.consignes_detected.length}`],
  ];

  if (result.details) {
    generalInfo.push(
      ["Confiance OCR", `${(result.details.confidence * 100).toFixed(1)}%`],
      ["Tests extraits", `${result.details.tests_count}`],
      ["Notifications envoyées", `${result.details.notifications_count}`],
      ["Latence OCR", `${result.details.ocr_latency_ms}ms`],
      ["Latence Pipeline", `${result.details.pipeline_latency_ms}ms`]
    );
  }

  autoTable(doc, {
    startY: yPosition,
    head: [["Paramètre", "Valeur"]],
    body: generalInfo,
    theme: "grid",
    headStyles: { fillColor: [59, 130, 246], fontSize: 10, fontStyle: "bold" },
    styles: { fontSize: 9 },
    margin: { left: 15, right: 15 },
  });

  yPosition = (doc as any).lastAutoTable.finalY + 15;

  // Tests reconnus
  if (result.details?.rules_output?.consignes_json?.tests_reconnus) {
    const tests = result.details.rules_output.consignes_json.tests_reconnus;

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text(`Tests Reconnus (${tests.length})`, 15, yPosition);
    yPosition += 8;

    tests.forEach((test: any, index: number) => {
      // Vérifier si on a besoin d'une nouvelle page
      if (yPosition > 250) {
        doc.addPage();
        yPosition = 20;
      }

      // Nom du test
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(30, 58, 138);
      doc.text(`${index + 1}. ${test.canonical_name || test.test_key}`, 15, yPosition);
      yPosition += 6;

      // Test key
      doc.setFontSize(9);
      doc.setFont("courier", "normal");
      doc.setTextColor(100);
      doc.text(test.test_key, 15, yPosition);
      yPosition += 8;

      // Tableau des informations du test
      const testInfo = [];

      if (test.confidence !== undefined) {
        testInfo.push(["Confiance", `${Math.round(test.confidence * 100)}%`]);
      }

      if (test.delai_optimal_heures) {
        testInfo.push(["Délai optimal", `${test.delai_optimal_heures}h`]);
      }

      if (test.flags && test.flags.length > 0) {
        testInfo.push(["Flags", test.flags.join(", ")]);
      }

      if (testInfo.length > 0) {
        autoTable(doc, {
          startY: yPosition,
          head: [["Attribut", "Valeur"]],
          body: testInfo,
          theme: "plain",
          styles: { fontSize: 8, cellPadding: 2 },
          columnStyles: {
            0: { fontStyle: "bold", cellWidth: 40 },
          },
          margin: { left: 20, right: 15 },
        });
        yPosition = (doc as any).lastAutoTable.finalY + 5;
      }

      // Consignes
      if (test.consignes && test.consignes.length > 0) {
        doc.setFontSize(9);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(0);
        doc.text("Consignes pré-analytiques:", 20, yPosition);
        yPosition += 5;

        doc.setFont("helvetica", "normal");
        doc.setTextColor(60);
        test.consignes.forEach((consigne: string) => {
          const lines = doc.splitTextToSize(`• ${consigne}`, pageWidth - 50);
          lines.forEach((line: string) => {
            if (yPosition > 280) {
              doc.addPage();
              yPosition = 20;
            }
            doc.text(line, 25, yPosition);
            yPosition += 5;
          });
        });
      }

      yPosition += 5;
      
      // Ligne de séparation entre tests
      doc.setDrawColor(220);
      doc.line(15, yPosition, pageWidth - 15, yPosition);
      yPosition += 8;
    });
  }

  // Erreurs (si présentes)
  if (result.errors && result.errors.length > 0) {
    if (yPosition > 250) {
      doc.addPage();
      yPosition = 20;
    }

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(220, 38, 38);
    doc.text("Erreurs Détectées", 15, yPosition);
    yPosition += 8;

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(0);

    result.errors.forEach((error) => {
      const lines = doc.splitTextToSize(`• ${error}`, pageWidth - 40);
      lines.forEach((line: string) => {
        if (yPosition > 280) {
          doc.addPage();
          yPosition = 20;
        }
        doc.text(line, 20, yPosition);
        yPosition += 5;
      });
    });
  }

  // Pied de page sur toutes les pages
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(
      `Page ${i} sur ${pageCount} - Pipeline HDS`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 10,
      { align: "center" }
    );
  }

  // Sauvegarder le PDF
  const filename = `rapport-test-hds-${result.test_id}-${Date.now()}.pdf`;
  doc.save(filename);
}
