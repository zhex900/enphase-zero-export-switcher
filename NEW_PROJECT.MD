#Amber Smart Shift Watch Dog

#Purpose
Amber electric is an electricty company that maximise home solar and battery setup. Smart Shift its their software that auto controls the battery. My setup is Tesla power wall 3. The aim is minimise electricy cost. and make a profit when possible. It sells electcity when it is high. Charges the batter when the price is cheap.

Here are some problems.

- Negative charge when exporting excessive solar power. I use enphase microinverter. Amber does not integrate with Enphase so it stops solar export when there is negative charge. I managed a worked around. So I can set Enphase grid profie to export zero when there is an export charge. This works. When there export power is positive, Enphase grid profile is reverted back to normal. WHen the weather is cloudy, the solar is not going to have excess power to export. There is still negative export charge. Enphase grid profile should be normal. Since solar won't be exporting.

- The major problem with Amber Smart Shift is doesnt do its job. Here are the problems.
- Charging from the gride at expensive rates, I don't want to charge from the grid at all. unless its under 5cents per kwh.
- Power from the grid when there is energy from the battery.
- discharge battery [at least it is not costing money]
- Not charging when there is solar.
- Not charging faster when there is extra solar
- Export solar when there is negative charge.
- Not selling when the rates are good.

# action

Build a new project, in a new folder.
Typescript
Run as lambda every minute

Monitor Smart Shift decision. Correct action when it is in bad state. I want reduce cost. This is the most important. only sell energy when the price is really good like over 50 cent per kw. Also only see upto 30%.
I want to be able to control these settings too. Sometime, I might need to use power when the energy is high. I dont' want to sell it and buy it back again. THe worst thing for Smart Shift is it charges the battery when it shouldn't not. Also it uses the grid when there is power in the battery. I want to avoid it.

login.js is for amber login to get access token
amber-api.js are examples to control the Tesla battery. It overrides Amber Smart Shift. This is only a backend schedule task for now. no ui.
WHen it runs it should check the smart shift status, verify/check if it is doing the right thing. if it is not override it for 30 mins.

check the price. if the price good to sell the override should be cancelled.

Avoid bad state.

Good state:the inverse of bad state.
