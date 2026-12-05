"""Builds templates/Little_Treasures_Tag_Template.xlsx and .csv.
Run from the project root: python tools/make_template.py"""
import csv
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

HEADERS = ["Gender", "Size", "Description", "Price", "Discount", "Donate", "Qty", "Category", "Notes", "Inclusion Flag"]
WIDTHS = [10, 9, 46, 10, 11, 10, 7, 13, 28, 15]
SIZES = ["NB", "0-3M", "3M", "3-6M", "6M", "6-12M", "9M", "12M", "18M", "24M",
         "2T", "3T", "4T", "5T", "4", "5", "6", "7", "8", "10", "12", "14", "16", "XS", "S", "M", "L", "XL"]
CATEGORIES = ["Clothing", "Shoes", "Toy", "Book", "Large", "Misc"]
ROWS = 300

wb = Workbook()
ws = wb.active
ws.title = "Data"
head_fill = PatternFill("solid", fgColor="F2C230")
for i, (h, w) in enumerate(zip(HEADERS, WIDTHS), start=1):
    c = ws.cell(row=1, column=i, value=h)
    c.font = Font(bold=True)
    c.fill = head_fill
    c.alignment = Alignment(horizontal="center")
    ws.column_dimensions[c.column_letter].width = w
ws.freeze_panes = "A2"
for r in range(2, ROWS + 2):
    ws.cell(row=r, column=4).number_format = '"$"#,##0.00'

lists = wb.create_sheet("Lists")
for col, (title, values) in enumerate([("Gender", ["Boy", "Girl", "N/A"]), ("Size", SIZES),
                                       ("YesNo", ["Y", "N"]), ("Category", CATEGORIES)], start=1):
    lists.cell(row=1, column=col, value=title).font = Font(bold=True)
    for r, v in enumerate(values, start=2):
        lists.cell(row=r, column=col, value=v)
lists.sheet_state = "hidden"

def dv(formula, cols, strict=True, prompt=None):
    v = DataValidation(type="list", formula1=formula, allow_blank=True, showErrorMessage=strict)
    v.errorStyle = "stop" if strict else "information"
    if prompt:
        v.promptTitle, v.prompt, v.showInputMessage = prompt
    for col in cols:
        v.add(f"{col}2:{col}{ROWS + 1}")
    ws.add_data_validation(v)

dv(f"=Lists!$A$2:$A$4", ["A"])
dv(f"=Lists!$B$2:$B${len(SIZES) + 1}", ["B"], strict=False)      # any size allowed, list is a suggestion
dv(f"=Lists!$C$2:$C$3", ["E", "F", "J"])
dv(f"=Lists!$D$2:$D${len(CATEGORIES) + 1}", ["H"], strict=False)
qty = DataValidation(type="whole", operator="between", formula1="1", formula2="100", allow_blank=True)
qty.error = "Qty is how many identical tags to print (1-100). Leave blank for 1."
qty.add(f"G2:G{ROWS + 1}")
ws.add_data_validation(qty)
price = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", allow_blank=True)
price.error = "Price must be a number, like 4 or 3.50"
price.add(f"D2:D{ROWS + 1}")
ws.add_data_validation(price)

info = wb.create_sheet("How to use")
lines = [
    ("Little Treasures Tag Template", True),
    ("Fill in one item per row on the Data tab, then import this file in the Tag Maker (Excel / Type tab).", False),
    ("", False),
    ("Gender — Boy, Girl or N/A (fills the circle on the tag)", False),
    ("Size — e.g. 3T, 12M, 6. Leave blank or N/A for toys and books.", False),
    ("Description — short is best: about 3 lines fit on a tag. Can be left blank to hand-write later.", False),
    ("Price — numbers only, e.g. 4 or 3.50", False),
    ("Discount — Y lets it go half price; N prints “No Disc” and adds ND to the barcode.", False),
    ("Donate — Y prints “Donate=D” if you want unsold items donated.", False),
    ("Qty — optional. How many identical tags to make (e.g. 5 T-shirts at $2 each). Blank = 1.", False),
    ("Category / Notes — for your own records; not printed.", False),
    ("Inclusion Flag — N skips the row when importing. Blank or Y = print it.", False),
    ("", False),
    ("Example rows (copy the style, not these items):", True),
]
for r, (text, bold) in enumerate(lines, start=1):
    c = info.cell(row=r, column=1, value=text)
    c.font = Font(bold=bold, size=14 if r == 1 else 11)
examples = [
    ["Boy", "3T", "Carter's puffer coat", 12, "Y", "Y", 1, "Clothing", "", "Y"],
    ["Girl", "12M", "Old Navy pink dress", 5, "N", "N", 1, "Clothing", "", "Y"],
    ["Boy", "4T", "T-shirts", 2, "Y", "Y", 5, "Clothing", "", "Y"],
    ["N/A", "", "Little Blue Truck board book", 3, "Y", "N", 1, "Book", "", "Y"],
]
start = len(lines) + 1
for i, h in enumerate(HEADERS, start=1):
    info.cell(row=start, column=i, value=h).font = Font(bold=True)
for r, row in enumerate(examples, start=start + 1):
    for i, v in enumerate(row, start=1):
        info.cell(row=r, column=i, value=v)
info.column_dimensions["A"].width = 12
info.column_dimensions["C"].width = 32

wb.active = 0
wb.save("templates/Little_Treasures_Tag_Template.xlsx")

with open("templates/Little_Treasures_Tag_Template.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["Gender", "Size", "Description", "Price", "Discount", "Donate", "Qty"])
    w.writerows([e[:7] for e in examples])
print("templates written")
