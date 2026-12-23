// Built-in datasets. The synthetic ones come from scripts/gen-vectors.py, not
// from this project's own generators, and the tests check them against it.

export const SAMPLES = [
  {
    id: 'numpy42',
    title: 'Synthetic: NumPy, seed 42',
    note: '100 + 15·randn(), rounded to 2 decimals',
    column: 'score',
    text: `score
107.45
97.93
109.72
122.85
96.49
96.49
123.69
111.51
92.96
108.14
93.05
93.01
103.63
71.30
74.13
91.57
84.81
104.71
86.38
78.82
121.98
96.61
101.01
78.63
91.83
101.66
82.74
105.64
90.99
95.62
90.97
127.78
99.80
84.13
112.34
81.69
103.13
70.60
80.08
102.95
111.08
102.57
98.27
95.48
77.82
89.20
93.09
115.86`,
  },
  {
    id: 'r123',
    title: 'Synthetic: R, seed 123',
    note: '7.4 + 0.35·rnorm(), rounded to 3 decimals',
    column: 'ph',
    text: `ph
7.204
7.319
7.946
7.425
7.445
8.000
7.561
6.957
7.160
7.244
7.828
7.526
7.540
7.439
7.205
8.025
7.574
6.712
7.645
7.235
7.026
7.324
7.041
7.145
7.181
6.810
7.693
7.454
7.002
7.839
7.549
7.297
7.713
7.707
7.688
7.641
7.594
7.378
7.293
7.267`,
  },
  {
    id: 'mtcars',
    title: 'Real data: 1974 road tests',
    note: 'Motor Trend measurements, R dataset mtcars',
    column: 'qsec',
    text: `model,mpg,disp,wt,qsec
Mazda RX4,21,160,2.62,16.46
Mazda RX4 Wag,21,160,2.875,17.02
Datsun 710,22.8,108,2.32,18.61
Hornet 4 Drive,21.4,258,3.215,19.44
Hornet Sportabout,18.7,360,3.44,17.02
Valiant,18.1,225,3.46,20.22
Duster 360,14.3,360,3.57,15.84
Merc 240D,24.4,146.7,3.19,20
Merc 230,22.8,140.8,3.15,22.9
Merc 280,19.2,167.6,3.44,18.3
Merc 280C,17.8,167.6,3.44,18.9
Merc 450SE,16.4,275.8,4.07,17.4
Merc 450SL,17.3,275.8,3.73,17.6
Merc 450SLC,15.2,275.8,3.78,18
Cadillac Fleetwood,10.4,472,5.25,17.98
Lincoln Continental,10.4,460,5.424,17.82
Chrysler Imperial,14.7,440,5.345,17.42
Fiat 128,32.4,78.7,2.2,19.47
Honda Civic,30.4,75.7,1.615,18.52
Toyota Corolla,33.9,71.1,1.835,19.9
Toyota Corona,21.5,120.1,2.465,20.01
Dodge Challenger,15.5,318,3.52,16.87
AMC Javelin,15.2,304,3.435,17.3
Camaro Z28,13.3,350,3.84,15.41
Pontiac Firebird,19.2,400,3.845,17.05
Fiat X1-9,27.3,79,1.935,18.9
Porsche 914-2,26,120.3,2.14,16.7
Lotus Europa,30.4,95.1,1.513,16.9
Ford Pantera L,15.8,351,3.17,14.5
Ferrari Dino,19.7,145,2.77,15.5
Maserati Bora,15,301,3.57,14.6
Volvo 142E,21.4,121,2.78,18.6`,
  },
];
