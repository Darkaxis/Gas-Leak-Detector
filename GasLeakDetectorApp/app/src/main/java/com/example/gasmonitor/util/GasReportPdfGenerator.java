package com.example.gasmonitor.util;

import com.example.gasmonitor.GasData;
import com.itextpdf.io.font.constants.StandardFonts;
import com.itextpdf.kernel.colors.DeviceRgb;
import com.itextpdf.kernel.font.PdfFont;
import com.itextpdf.kernel.font.PdfFontFactory;
import com.itextpdf.kernel.pdf.PdfDocument;
import com.itextpdf.kernel.pdf.PdfWriter;
import com.itextpdf.kernel.pdf.canvas.draw.SolidLine;
import com.itextpdf.layout.Document;
import com.itextpdf.layout.borders.SolidBorder;
import com.itextpdf.layout.element.AreaBreak;
import com.itextpdf.layout.element.Cell;
import com.itextpdf.layout.element.Div;
import com.itextpdf.layout.element.LineSeparator;
import com.itextpdf.layout.element.Paragraph;
import com.itextpdf.layout.element.Table;
import com.itextpdf.layout.property.TextAlignment;
import com.itextpdf.layout.property.UnitValue;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public final class GasReportPdfGenerator {
    private GasReportPdfGenerator() {
    }

    public static byte[] generate(Map<String, List<GasData>> allDevicesData) throws IOException {
        ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
        PdfWriter writer = new PdfWriter(outputStream);
        PdfDocument pdf = new PdfDocument(writer);
        Document document = new Document(pdf);
        document.setMargins(36, 36, 48, 36);

        PdfFont headerFont = PdfFontFactory.createFont(StandardFonts.HELVETICA_BOLD);
        PdfFont normalFont = PdfFontFactory.createFont(StandardFonts.HELVETICA);
        PdfFont italicFont = PdfFontFactory.createFont(StandardFonts.HELVETICA_OBLIQUE);

        DeviceRgb brandTeal = new DeviceRgb(15, 118, 110);
        DeviceRgb slateDark = new DeviceRgb(15, 23, 42);
        DeviceRgb safeGreen = new DeviceRgb(5, 150, 105);
        DeviceRgb warnAmber = new DeviceRgb(217, 119, 6);
        DeviceRgb dangerRed = new DeviceRgb(220, 38, 38);

        document.add(new Paragraph("SmartGas Safety Report")
                .setFont(headerFont)
                .setFontSize(22)
                .setFontColor(brandTeal)
                .setTextAlignment(TextAlignment.CENTER)
                .setMarginTop(16));

        document.add(new Paragraph("Generated on " +
                new SimpleDateFormat("MMMM dd, yyyy 'at' hh:mm a", Locale.getDefault()).format(new Date()))
                .setFont(italicFont)
                .setFontSize(11)
                .setFontColor(new DeviceRgb(100, 116, 139))
                .setTextAlignment(TextAlignment.CENTER)
                .setMarginTop(4));

        document.add(new LineSeparator(new SolidLine(1f))
                .setMarginTop(14)
                .setMarginBottom(16));

        document.add(new Paragraph("Device Summary")
                .setFont(headerFont)
                .setFontSize(14)
                .setFontColor(slateDark));

        Table summaryTable = new Table(new float[]{1, 3, 2, 2})
                .setWidth(UnitValue.createPercentValue(100))
                .setMarginTop(8);

        summaryTable.addHeaderCell(headerCell("No.", headerFont));
        summaryTable.addHeaderCell(headerCell("Device ID", headerFont));
        summaryTable.addHeaderCell(headerCell("Latest Level", headerFont));
        summaryTable.addHeaderCell(headerCell("Status", headerFont));

        int index = 1;
        for (Map.Entry<String, List<GasData>> entry : allDevicesData.entrySet()) {
            String deviceId = entry.getKey();
            List<GasData> dataList = entry.getValue();

            summaryTable.addCell(bodyCell(String.valueOf(index++), normalFont));
            summaryTable.addCell(bodyCell(deviceId, normalFont));

            if (dataList != null && !dataList.isEmpty()) {
                double gasLevel = dataList.get(0).getGasLevel();
                String status = GasLevelFormatter.getSeverityLabel(gasLevel);
                DeviceRgb color = getSeverityRgb(gasLevel, safeGreen, warnAmber, dangerRed);

                summaryTable.addCell(bodyCell(String.format(Locale.getDefault(), "%.1f PPM", gasLevel), normalFont));
                summaryTable.addCell(new Cell().add(
                        new Paragraph(status).setFont(headerFont).setFontSize(10).setFontColor(color)));
            } else {
                summaryTable.addCell(bodyCell("N/A", normalFont));
                summaryTable.addCell(bodyCell("No Data", normalFont));
            }
        }

        document.add(summaryTable);
        if (!allDevicesData.isEmpty()) {
            document.add(new AreaBreak());
        }

        int deviceIndex = 0;
        int totalDevices = allDevicesData.size();
        for (Map.Entry<String, List<GasData>> entry : allDevicesData.entrySet()) {
            deviceIndex++;
            String deviceId = entry.getKey();
            List<GasData> dataList = entry.getValue();

            document.add(new Paragraph("Device: " + deviceId)
                    .setFont(headerFont)
                    .setFontSize(15)
                    .setFontColor(slateDark)
                    .setBackgroundColor(new DeviceRgb(241, 245, 249))
                    .setPadding(8)
                    .setMarginBottom(10));

            if (dataList == null || dataList.isEmpty()) {
                document.add(new Paragraph("No readings available for this device.")
                        .setFont(italicFont)
                        .setFontSize(11));
            } else {
                double gasLevel = dataList.get(0).getGasLevel();
                DeviceRgb boxColor;
                switch (GasLevelFormatter.getSeverity(gasLevel)) {
                    case HIGH:
                        boxColor = new DeviceRgb(254, 226, 226);
                        break;
                    case MODERATE:
                        boxColor = new DeviceRgb(254, 243, 199);
                        break;
                    default:
                        boxColor = new DeviceRgb(209, 250, 229);
                        break;
                }

                Div statusBox = new Div()
                        .setBackgroundColor(boxColor)
                        .setPadding(10)
                        .setBorder(new SolidBorder(0.5f))
                        .setMarginBottom(14);

                statusBox.add(new Paragraph("Current Gas Concentration: " +
                        String.format(Locale.getDefault(), "%.1f PPM", gasLevel))
                        .setFont(headerFont)
                        .setFontSize(12));
                statusBox.add(new Paragraph("Status: " + GasLevelFormatter.getSeverityLabel(gasLevel))
                        .setFont(normalFont)
                        .setFontSize(11)
                        .setMarginTop(4));
                document.add(statusBox);

                document.add(new Paragraph("Recent Measurement History")
                        .setFont(headerFont)
                        .setFontSize(12)
                        .setMarginTop(4));

                Table historyTable = new Table(new float[]{1, 3, 3})
                        .setWidth(UnitValue.createPercentValue(100))
                        .setMarginTop(6);

                historyTable.addHeaderCell(headerCell("No.", headerFont));
                historyTable.addHeaderCell(headerCell("Concentration", headerFont));
                historyTable.addHeaderCell(headerCell("Timestamp", headerFont));

                int rows = Math.min(dataList.size(), 15);
                for (int i = 0; i < rows; i++) {
                    GasData reading = dataList.get(i);
                    DeviceRgb rowColor = getSeverityRgb(reading.getGasLevel(), safeGreen, warnAmber, dangerRed);

                    historyTable.addCell(bodyCell(String.valueOf(i + 1), normalFont));
                    historyTable.addCell(new Cell().add(
                            new Paragraph(String.format(Locale.getDefault(), "%.1f PPM (%s)",
                                    reading.getGasLevel(),
                                    GasLevelFormatter.getSeverityLabel(reading.getGasLevel())))
                                    .setFont(normalFont)
                                    .setFontSize(10)
                                    .setFontColor(rowColor)));
                    historyTable.addCell(bodyCell(GasLevelFormatter.formatDisplayDate(reading.getDate()), normalFont));
                }

                document.add(historyTable);
            }

            if (deviceIndex < totalDevices) {
                document.add(new AreaBreak());
            }
        }

        document.close();
        return outputStream.toByteArray();
    }

    private static Cell headerCell(String text, PdfFont font) {
        return new Cell()
                .setBackgroundColor(new DeviceRgb(241, 245, 249))
                .add(new Paragraph(text).setFont(font).setFontSize(10));
    }

    private static Cell bodyCell(String text, PdfFont font) {
        return new Cell().add(new Paragraph(text).setFont(font).setFontSize(10));
    }

    private static DeviceRgb getSeverityRgb(double gasLevel, DeviceRgb safe, DeviceRgb warn, DeviceRgb danger) {
        switch (GasLevelFormatter.getSeverity(gasLevel)) {
            case HIGH:
                return danger;
            case MODERATE:
                return warn;
            default:
                return safe;
        }
    }
}
